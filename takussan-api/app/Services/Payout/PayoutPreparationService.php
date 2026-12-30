<?php

namespace App\Services\Payout;

use App\Models\Agency;
use App\Models\BookingPayment;
use App\Models\Enums\Currency;
use App\Models\Enums\PayeeRole;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Models\PayoutMethod;
use App\Models\User;
use App\Services\Billing\PlatformCommission;
use App\Services\Payments\AmountsByCurrency;
use Carbon\CarbonInterface;
use Illuminate\Support\Collection;

/**
 * TCK-594 (ADR-0039 §3) — préparer un reversement : choisir un bailleur et une période, puis LIRE
 * un calcul qu'on ne peut pas réécrire. Rien n'est écrit ici ; `POST /api/payouts` recalcule tout
 * depuis les identifiants des pièces que cette lecture rend.
 */
final class PayoutPreparationService
{
    public function __construct(
        private readonly PayoutCalculator $calculator,
        private readonly PayoutApprovalRule $approvalRule,
        private readonly PayoutClawbacks $clawbacks,
        private readonly PayoutCredits $credits,
        private readonly EncaissementDuBailleur $duBailleur,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function prepare(User $issuer, User $landlord, CarbonInterface $start, CarbonInterface $end, ?int $agencyId = null): array
    {
        // Comme `PayoutService::create` : le super-admin désigne l'agence ; pour tout autre, c'est celle
        // de son profil actif.
        $agencyId = $issuer->agitEnConsole() && $agencyId !== null ? $agencyId : $issuer->agency_id;
        abort_code_if($agencyId === null, 403, 'payout.agency_required');
        $agency = Agency::query()->findOrFail($agencyId);

        // P281.05 (TCK-3475) — les refus de personne de la création, rendus dès la lecture du calcul.
        BeneficiaireDuReversement::verifierPour($issuer, $landlord, $agency);

        // TCK-2064 (P178.01) — une pièce encaissée par la plateforme attend son `PlatformPayout` payé.
        $leasePayments = $this->calculator->exceptAwaitingPlatform($this->calculator->leasePayments((int) $agency->id, (int) $landlord->id, $start, $end), $agency)->get();
        $bookingPayments = $this->calculator->exceptAwaitingPlatform($this->calculator->bookingPayments((int) $agency->id, (int) $landlord->id, $start, $end), $agency)->get();

        // P206.01 — la pénalité réglée dans la période, ligne propre, avec la même attente de la plateforme.
        $lateFees = $this->calculator->exceptLateFeesAwaitingPlatform(
            $this->calculator->lateFees((int) $agency->id, (int) $landlord->id, $start, $end)->get(),
            $agency,
        );

        // P355.01, P355.04 — l'indemnité de départ et la part retenue sur la caution, réglées dans la période.
        $invoices = $this->calculator->exceptInvoicesAwaitingPlatform($this->calculator->leaseInvoices((int) $agency->id, (int) $landlord->id, $start, $end), $agency)->get();

        // P268.01 — la préparation est une lecture : les pièces d'une autre devise que celle de l'agence n'y
        // entrent pas dans les lignes (un reversement les refuse), et leurs totaux suivent à part.
        $own = PayoutCalculator::agencyCurrency($agency)->value;
        $computations = $this->calculator->computeByCurrency(
            $agency,
            $leasePayments,
            $bookingPayments,
            $this->calculator->rechargeableBills((int) $agency->id, (int) $landlord->id)->get(),
            [],
            $lateFees,
            [],
            $invoices,
        );
        $computation = $this->withPlatformFee($computations[$own], $leasePayments, $bookingPayments, $invoices);

        // P281.01 (TCK-3473 ; ADR-0039, amendement du 2026-12-24) — la reprise due s'impute ici comme à la création :
        // `net` est celui qui sera enregistré, et c'est sur lui que se juge l'approbation.
        // P351.03 (ADR-0159, point 5) — ce que l'agence lui doit s'ajoute, sur sa propre ligne, avant la reprise.
        $credits = $this->credits->outstanding((int) $agency->id, (int) $landlord->id);
        $credited = round((float) $credits->sum('amount'), 2);
        $outstanding = $this->clawbacks->outstanding((int) $agency->id, (int) $landlord->id);
        $afterClawback = $this->clawbacks->applyTo($outstanding, round((float) $computation['totals']['net'] + $credited, 2), $own);
        $computation['totals']['credit'] = $credited;
        $computation['totals']['clawback'] = $afterClawback['clawback'];
        $computation['totals']['net'] = $afterClawback['net'];

        $threshold = $agency->payout_approval_threshold;

        return array_merge($computation, AmountsByCurrency::others(array_column($computations, 'totals', 'currency'), $own, ['gross', 'commission', 'fees', 'net']), [
            'agency_id' => $agency->id,
            'landlord_id' => $landlord->id,
            'period_start' => $start->toDateString(),
            'period_end' => $end->toDateString(),
            // TCK-4012 (point 2.9) — tout ce que le bailleur doit encore, imputé ici ou non.
            'clawback_outstanding' => round((float) $outstanding->sum('remaining'), 2),
            'credits' => PayoutCredits::lignes($credits),
            // P351.04 (ADR-0159, point 6) — ce que le bailleur a reçu lui-même : dit, jamais compté.
            'received_by_landlord' => $this->duBailleur->lignes($agency, (int) $landlord->id, $start, $end),
            // VERIF-594 M-1 — la même règle que la création : le cumul non approuvé compte.
            'requires_approval' => $this->approvalRule->requiresApproval($agency, (float) $computation['totals']['net'], $own, PayeeRole::Landlord, (int) $landlord->id),
            'approval_threshold' => $threshold !== null ? (float) $threshold : null,
            'approval_window_days' => PayoutApprovalRule::WINDOW_DAYS,
            'awaiting_platform' => $this->awaitingPlatform($agency, $landlord, $start, $end, $leasePayments, $bookingPayments, $lateFees, $invoices),
            // TCK-2154 (P200.02) — les acomptes d'une réservation close dont le remboursement est à
            // traiter : écartés du calcul, et dits ici pour que l'agence sache pourquoi.
            'held_for_refund' => $this->calculator->bookingPaymentsHeldForRefund((int) $agency->id, (int) $landlord->id, $start, $end)
                ->get()
                ->map(fn (BookingPayment $p) => [
                    'id' => (int) $p->id,
                    'booking_id' => (int) $p->booking_id,
                    'booking_reference' => $p->booking?->reference_number,
                    'amount' => (float) $p->amount,
                    'currency' => PayoutCalculator::currencyCodeOf($p->currency, $agency),
                    'paid_at' => $p->paid_at?->toIso8601String(),
                ])
                ->values()
                ->all(),
            // La forme masquée seule : l'agence ne lit jamais le numéro en clair (ADR-0039 §6).
            'payout_methods' => PayoutMethod::query()
                ->with('verifications.verifier')
                ->where('user_id', $landlord->id)
                ->orderByDesc('is_default')
                ->orderBy('id')
                ->get()
                ->map(fn (PayoutMethod $m) => [
                    'id' => $m->id,
                    'kind' => $m->kind?->value,
                    'masked_identifier' => $m->masked_identifier,
                    'is_default' => $m->is_default,
                    // VERIF-594 M-6 — vérifiée par CETTE agence, la seule qui paie.
                    'verified' => $m->isVerifiedFor((int) $agency->id),
                    'verified_by' => $m->verificationFor((int) $agency->id)?->verifierForStaff(),
                ])
                ->values()
                ->all(),
        ]);
    }

    /**
     * P281.10 (TCK-3477) — les pièces de la période que `exceptAwaitingPlatform()` a écartées : la plateforme les a
     * encaissées et ne les a pas encore versées à l'agence. Dites à part, hors des lignes et des totaux.
     *
     * @param  Collection<int, LeasePayment>  $leasePayments  les loyers gardés
     * @param  Collection<int, BookingPayment>  $bookingPayments  les acomptes gardés
     * @param  Collection<int, LeasePayment>  $lateFees  les pénalités gardées
     * @param  Collection<int, Invoice>  $invoices  les factures gardées
     * @return list<array{kind: string, id: int, payment_type: ?string, reference: ?string, amount: float, currency: string, paid_at: ?string}>
     */
    private function awaitingPlatform(Agency $agency, User $landlord, CarbonInterface $start, CarbonInterface $end, Collection $leasePayments, Collection $bookingPayments, Collection $lateFees, Collection $invoices): array
    {
        $scope = [(int) $agency->id, (int) $landlord->id, $start, $end];

        // Le calcul lui-même donne les montants (nets des remboursements), par devise : jamais une seconde règle.
        $computations = $this->calculator->computeByCurrency(
            $agency,
            $this->calculator->leasePayments(...$scope)->whereKeyNot($leasePayments->modelKeys())->get(),
            $this->calculator->bookingPayments(...$scope)->whereKeyNot($bookingPayments->modelKeys())->get(),
            collect(),
            [],
            $this->calculator->lateFees(...$scope)->whereKeyNot($lateFees->modelKeys())->get(),
            [],
            $this->calculator->leaseInvoices(...$scope)->whereKeyNot($invoices->modelKeys())->get(),
        );

        $waiting = [];
        foreach (['lease_payments' => 'lease_payment', 'booking_payments' => 'booking_payment', 'late_fees' => 'late_fee', 'lease_invoices' => 'lease_invoice'] as $lines => $kind) {
            foreach ($computations as $currency => $computation) {
                foreach ($computation['lines'][$lines] as $line) {
                    $waiting[] = [
                        'kind' => $kind,
                        'id' => (int) $line['id'],
                        // TCK-4058 — des charges ou une pénalité ne se disent pas « Loyer ».
                        'payment_type' => $line['payment_type'] ?? null,
                        'reference' => $line['lease_reference'] ?? $line['booking_reference'] ?? null,
                        'amount' => (float) $line['amount'],
                        'currency' => $currency,
                        'paid_at' => $line['paid_at'],
                    ];
                }
            }
        }

        return $waiting;
    }

    /**
     * TCK-2074 (P178.03, décision du porteur du 2026-10-23) — l'agence porte la commission de la
     * plateforme (`features.md` § 1.5, « retenue à la source ») : le reversement au bailleur n'en
     * change pas. La préparation la MONTRE, ligne par ligne, sur les pièces soldées par la
     * plateforme : son taux (`platform_fee_pct_at_payment`), son montant arrondi comme la clôture
     * (`PlatformPayoutService::closeForAgency`) et ce que l'agence en a reçu. Quand le taux appliqué
     * au bailleur est inférieur, `commission_below_platform_fee` avertit, sans rien bloquer.
     *
     * Lecture de la préparation seule : le relevé de gérance emprunte `compute()` et n'en dit rien.
     *
     * @param  array<string, mixed>  $computation
     * @param  Collection<int, LeasePayment>  $leasePayments
     * @param  Collection<int, BookingPayment>  $bookingPayments
     * @param  Collection<int, Invoice>  $invoices
     * @return array<string, mixed>
     */
    private function withPlatformFee(array $computation, Collection $leasePayments, Collection $bookingPayments, Collection $invoices): array
    {
        $currency = (string) $computation['currency'];
        $total = 0.0;

        foreach (['lease_payments' => $leasePayments, 'booking_payments' => $bookingPayments, 'lease_invoices' => $invoices] as $key => $payments) {
            $settled = $this->settledByPlatform($payments);
            $byId = $payments->keyBy('id');

            foreach ($computation['lines'][$key] as $i => $line) {
                $payment = $byId->get($line['id']);
                $isSettled = isset($settled[$line['id']]);
                $rate = $isSettled ? (float) ($payment?->platform_fee_pct_at_payment ?? 0) : null;
                $fee = $rate !== null && $payment !== null ? PlatformCommission::of($payment, (float) $line['amount'], 0.0, $currency)['base'] : null;
                $total += $fee ?? 0.0;

                $computation['lines'][$key][$i] += [
                    'settled_by_platform' => $isSettled,
                    'platform_fee_rate' => $rate,
                    'platform_fee' => $fee,
                    'agency_received' => $fee !== null ? Currency::roundAmount((float) $line['amount'] - $fee, $currency) : null,
                    'commission_below_platform_fee' => $rate !== null && (float) $line['commission_rate'] < $rate,
                ];
            }
        }

        $computation['totals']['platform_fee'] = Currency::roundAmount($total, $currency);

        return $computation;
    }

    /**
     * Les pièces soldées par une intégration globale, en une requête : le complément de
     * `whereNotSettledByPlatform` (TCK-1415), la lecture SQL de `isSettledByPlatform()`.
     *
     * @param  Collection<int, LeasePayment|BookingPayment|Invoice>  $payments
     * @return array<int, true>
     */
    private function settledByPlatform(Collection $payments): array
    {
        if ($payments->isEmpty()) {
            return [];
        }

        $model = $payments->first();
        $notSettled = FacturesDuBailleur::horsPlateforme($model->newQuery()->whereKey($payments->modelKeys()))->pluck('id')->all();

        return array_fill_keys(array_diff($payments->modelKeys(), $notSettled), true);
    }
}
