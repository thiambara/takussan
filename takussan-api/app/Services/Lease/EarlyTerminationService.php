<?php

namespace App\Services\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Settings\EditablePlatformSettings;
use App\Events\Lease\LeaseEarlyTerminationCancelled;
use App\Events\Lease\LeaseEarlyTerminationConfirmed;
use App\Events\Lease\LeaseEarlyTerminationRequested;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Setting;
use App\Models\User;
use App\Services\Admin\PlatformSettingService;
use App\Services\Commission\CommissionLedgerService;
use App\Services\Invoice\GestesDeLaFacture;
use App\Services\Invoice\InvoiceNumberAllocator;
use App\Services\Model\InvoiceService;
use App\Services\Model\LeaseService;
use App\Services\Model\ReferenceNumberGenerator;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payout\EncaissementDuBailleur;
use App\Services\Payout\PayoutCalculator;
use App\Services\Payout\PayoutClawbacks;
use App\Support\ScopedSetting;
use Carbon\Carbon;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * TCK-090 — Early-termination workflow.
 *
 * Three transitions exposed by the public API:
 *   - request: `active|expired` lease → `terminating`, penalty invoice
 *     created, notice period starts.
 *   - cancel:  `terminating` → `active` while `effective_date > today` and
 *     the penalty invoice has not yet flipped to `paid`.
 *   - confirm: `terminating` → `terminated` once `effective_date` is
 *     reached AND the penalty invoice is settled. Invoked by the daily
 *     `ConfirmEarlyTerminationsJob` or manually by an agent.
 *
 * Penalty formula
 *   `months_remaining = ceil((end_date − effective_date) / 30)`
 *   `penalty = monthly_rent × Setting('lease.early_termination_penalty_months')`
 *   capped at `months_remaining` (you can't penalize more months than what
 *   actually remained on the contract). Setting default = 2.
 *
 * Note on enum case naming: PHP enum cases use PascalCase, so
 * `LeaseStatus::Terminating` corresponds to the DB string `terminating`.
 */
class EarlyTerminationService
{
    public const SETTING_KEY = 'lease.early_termination_penalty_months';

    public const SETTING_DEFAULT_MONTHS = 2;

    public const DEFAULT_NOTICE_DAYS = 30;

    public const REQUESTABLE_STATUSES = [
        LeaseStatus::Active,
        LeaseStatus::Expired,
    ];

    /**
     * @param  array{effective_date:string, reason?:string|null, requested_by_role?:string|null}  $data
     * @param  bool  $sansIndemnite  P345.02 — la console met fin au bail : le locataire n'a rien demandé, il ne doit rien.
     */
    public function request(Lease $lease, User $actor, array $data, bool $sansIndemnite = false): Lease
    {
        return DB::transaction(function () use ($lease, $actor, $data, $sansIndemnite) {
            // Lock the row to serialize concurrent requests; without this,
            // two clients can both pass the `Terminating` guard and end up
            // creating two penalty invoices.
            $lease = Lease::query()->lockForUpdate()->findOrFail($lease->id);

            $this->guardRequestable($lease);

            $notice = $this->resolveNoticeDays($lease);
            $effective = Carbon::parse($data['effective_date'])->startOfDay();

            $minEffective = $this->premiereDateDEffet($lease);
            if ($effective->lt($minEffective)) {
                throw ValidationException::withMessages([
                    'effective_date' => [__('messages.lease_early_termination_notice_too_short', [
                        'min' => $minEffective->toDateString(),
                    ])],
                ])->status(422);
            }

            // Caller hits a normal end-of-contract: the lease expires by itself,
            // no penalty applies. TCK-3772 (ADR-0151 § 2) — une vente n'a pas de fin : une ancienne date ne la retient pas.
            if ($lease->type !== LeaseType::Sale && $lease->end_date && $effective->gte(Carbon::parse($lease->end_date))) {
                throw ValidationException::withMessages([
                    'effective_date' => [__('messages.lease_early_termination_after_end_date')],
                ])->status(422);
            }

            $penalty = $sansIndemnite ? 0.0 : $this->computePenalty($lease, $effective);
            $invoice = $penalty > 0 ? $this->createPenaltyInvoice($lease, $actor, $penalty, $effective, $notice) : null;

            $lease->forceFill([
                'status' => LeaseStatus::Terminating,
                'early_termination_requested_at' => now(),
                'early_termination_requested_by' => $actor->id,
                'early_termination_effective_date' => $effective->toDateString(),
                'early_termination_penalty_amount' => $penalty,
                'early_termination_penalty_waived_at' => null,
                'early_termination_reason' => isset($data['reason']) ? trim((string) $data['reason']) : null,
                'notice_period_days' => $notice,
                'early_termination_invoice_id' => $invoice?->id,
            ])->save();

            activity('Lease')
                ->performedOn($lease)
                ->causedBy($actor)
                ->withProperties([
                    'effective_date' => $effective->toDateString(),
                    'penalty_amount' => $penalty,
                    'invoice_id' => $invoice?->id,
                    'reason' => $lease->early_termination_reason,
                    'requested_by_role' => $data['requested_by_role'] ?? null,
                ])
                ->event('lease_early_termination_requested')
                ->log('lease_early_termination_requested');

            $lease->refresh();
            LeaseEarlyTerminationRequested::dispatch($lease, $invoice, $actor);

            return $lease;
        });
    }

    public function cancel(Lease $lease, User $actor): Lease
    {
        // TCK-3902 — la demande que l'appelant a jugée : c'est elle, et pas une autre, qui s'annule.
        $demandeur = $lease->early_termination_requested_by;

        return DB::transaction(function () use ($lease, $actor, $demandeur) {
            // ADR-0148 (TCK-3774) — le bien avant le bail : le retour se juge comme une activation, sous le même verrou.
            $lease = LeaseService::verrouillerLeBienPuisLeBail($lease);

            if (! GestesDuBail::preavisEnCours($lease) || $lease->early_termination_requested_by !== $demandeur) {
                throw ValidationException::withMessages([
                    'status' => [__('messages.lease_early_termination_not_in_progress')],
                ])->status(422);
            }

            if (! GestesDuBail::annulationDuPreavisOuverte($lease)) {
                throw ValidationException::withMessages([
                    'effective_date' => [__('messages.lease_early_termination_window_closed')],
                ])->status(422);
            }

            BauxEnCours::refuserLeRetour($lease);

            // Lock the penalty invoice (when present) before checking its
            // status: without the lock, a payment processor could flip
            // Sent → Paid in a parallel transaction between this guard and
            // the void below, and we'd cancel a paid invoice. The lease
            // lock above is not enough — payments don't touch the lease row.
            $invoiceId = $lease->early_termination_invoice_id;
            $invoice = $invoiceId ? Invoice::query()->lockForUpdate()->find($invoiceId) : null;

            if ($invoice && $invoice->status === InvoiceStatus::Paid) {
                throw ValidationException::withMessages([
                    'invoice' => [__('messages.lease_early_termination_penalty_paid')],
                ])->status(422);
            }

            // TCK-669 (P04.03, ADR-0039 §7) — la pénalité naît émise et numérotée : elle ne
            // s'annule que par un avoir, comme toute facture émise. Déjà annulée à part, elle
            // n'en reçoit pas un second.
            if ($invoice && ! in_array($invoice->status, [InvoiceStatus::Cancelled, InvoiceStatus::Void], true)) {
                app(InvoiceService::class)->cancel($invoice, $actor, duPreavis: true);
            }

            // TCK-3902 — ce que la ligne va perdre, gardé au journal.
            $efface = [
                'requested_by' => $lease->early_termination_requested_by,
                'requested_by_party' => PartieDeLaRupture::demandeur($lease),
                'effective_date' => $lease->early_termination_effective_date?->toDateString(),
                'reason' => $lease->early_termination_reason,
                'cancelled_invoice_id' => $invoiceId,
            ];

            $lease->forceFill([
                'status' => LeaseStatus::Active,
                'early_termination_requested_at' => null,
                'early_termination_requested_by' => null,
                'early_termination_effective_date' => null,
                'early_termination_penalty_amount' => null,
                'early_termination_penalty_waived_at' => null,
                'early_termination_reason' => null,
                // TCK-2906 — le préavis est un terme du contrat, saisi à la création : l'annulation d'un
                // départ ne le remet plus à nul (un 90 signé redevenait le défaut de 30 jours).
                'early_termination_invoice_id' => null,
            ])->save();

            activity('Lease')
                ->performedOn($lease)
                ->causedBy($actor)
                ->withProperties($efface)
                ->event('lease_early_termination_cancelled')
                ->log('lease_early_termination_cancelled');

            $lease->refresh();
            LeaseEarlyTerminationCancelled::dispatch($lease, $actor);

            return $lease;
        });
    }

    public function confirm(Lease $lease, ?User $actor = null): Lease
    {
        return DB::transaction(function () use ($lease, $actor) {
            $lease = Lease::query()->lockForUpdate()->findOrFail($lease->id);

            if (! GestesDuBail::preavisEnCours($lease)) {
                throw ValidationException::withMessages([
                    'status' => [__('messages.lease_early_termination_not_in_progress')],
                ])->status(422);
            }

            $effective = $lease->early_termination_effective_date
                ? Carbon::parse($lease->early_termination_effective_date)->startOfDay()
                : null;
            if ($effective && $effective->gt(now()->startOfDay())) {
                throw ValidationException::withMessages([
                    'effective_date' => [__('messages.lease_early_termination_too_early')],
                ])->status(422);
            }

            $penalty = (float) ($lease->early_termination_penalty_amount ?? 0);
            if ($penalty > 0 && $lease->early_termination_penalty_waived_at === null && ! $this->isPenaltyPaid($lease)) {
                throw ValidationException::withMessages([
                    'invoice' => [__('messages.lease_early_termination_penalty_unpaid')],
                ])->status(422);
            }

            // TCK-1151 (P81.01) — le loyer reste dû jusqu'à la date d'effet, pas au-delà : les
            // échéances dont la période commence après elle s'annulent ; une échéance postérieure
            // déjà engagée fait refuser la confirmation (409), le bail reste en préavis.
            app(LeaseExitScheduleService::class)->cancelAfterExit($lease, $effective ?? now()->startOfDay(), $actor);

            $lease->forceFill([
                'status' => LeaseStatus::Terminated,
                'terminated_at' => now(),
                'terminated_by_id' => $lease->early_termination_requested_by ?? $actor?->id,
                'termination_reason' => $lease->early_termination_reason,
            ])->save();

            if ($lease->type === LeaseType::Sale) {
                app(CommissionLedgerService::class)->cancelForCancelledSale($lease, $actor);
                $this->reprendreAuVendeur($lease);
            }

            activity('Lease')
                ->performedOn($lease)
                ->causedBy($actor)
                ->withProperties([
                    'effective_date' => $effective?->toDateString(),
                    'penalty_amount' => $penalty,
                    'invoice_id' => $lease->early_termination_invoice_id,
                ])
                ->event('lease_early_termination_confirmed')
                ->log('lease_early_termination_confirmed');

            $lease->refresh();
            LeaseEarlyTerminationConfirmed::dispatch($lease, $actor);

            return $lease;
        });
    }

    /**
     * P362.02 (ADR-0174, point 6) — la vente annulée rend tout à l'acheteur : ce que l'agence avait déjà versé au vendeur se
     * reprend sur ses versements suivants, et la commission de ce qu'il a reçu lui-même tombe.
     */
    private function reprendreAuVendeur(Lease $vente): void
    {
        LeasePayment::query()->where('lease_id', $vente->id)
            ->whereIn('payment_type', array_column(PayoutCalculator::SALE_TYPES, 'value'))
            ->where('status', PaymentStatus::Paid->value)
            ->orderBy('id')->lockForUpdate()->get()
            ->each(fn (LeasePayment $piece) => app(PayoutClawbacks::class)->recordRefund($piece, (float) $piece->amount, now(), rembourse: false));
        app(EncaissementDuBailleur::class)->suivreLaVente($vente);
    }

    /**
     * P355.02 (ADR-0039, dernier amendement du 2026-12-26, point 3) — l'agence renonce à l'indemnité de départ : sa facture
     * s'annule par un avoir, et le bail se clôt à la date d'effet comme si elle ne devait rien. Vaut aussi pour une facture
     * déjà annulée à part, qui tenait le bail en préavis pour toujours.
     */
    public function waivePenalty(Lease $lease, User $actor, string $motif): Lease
    {
        $lease = DB::transaction(function () use ($lease, $actor, $motif): Lease {
            $lease = Lease::query()->lockForUpdate()->findOrFail($lease->id);
            abort_code_unless(GestesDuBail::indemniteEnCours($lease), 422, 'lease.exit_penalty_not_due');

            $invoice = Invoice::query()->lockForUpdate()->find($lease->early_termination_invoice_id);
            abort_code_if($invoice?->status === InvoiceStatus::Paid, 422, 'lease.exit_penalty_paid');
            if ($invoice !== null && GestesDeLaFacture::annulable($invoice)) {
                app(InvoiceService::class)->cancel($invoice, $actor, duPreavis: true);
            }

            $lease->forceFill(['early_termination_penalty_waived_at' => now()])->save();

            activity('Lease')
                ->performedOn($lease)
                ->causedBy($actor)
                ->withProperties([
                    'reason' => $motif,
                    'penalty_amount' => (float) $lease->early_termination_penalty_amount,
                    'invoice_id' => $invoice?->id,
                ])
                ->event('lease_exit_penalty_waived')
                ->log('lease_exit_penalty_waived');

            return $lease->refresh();
        });

        rescue(function () use ($lease, $actor): void {
            $avis = app(AvisAuxPartiesDuBail::class);
            $params = ['amount' => NotificationRenderer::money($lease->early_termination_penalty_amount, $lease->currency)];
            $avis->auLocataire($lease, NotificationCode::LeaseExitPenaltyWaived, $params);
            $avis->auBailleur($lease, NotificationCode::LeaseExitPenaltyWaived, $params, $actor);
        });

        return $lease;
    }

    /**
     * Pure calculation — exposed publicly so the frontend can request a
     * preview without actually opening a request.
     */
    public function computePenalty(Lease $lease, CarbonInterface $effectiveDate): float
    {
        $monthlyRent = (float) ($lease->monthly_rent ?? 0);
        if ($monthlyRent <= 0) {
            return 0.0;
        }

        if (! $this->penaltyApplies($lease)) {
            return 0.0;
        }
        $end = Carbon::parse($lease->end_date);
        if ($effectiveDate->gte($end)) {
            return 0.0;
        }

        $diffDays = max(1, (int) $effectiveDate->copy()->startOfDay()->diffInDays($end->copy()->startOfDay(), false));
        $monthsRemaining = (int) ceil($diffDays / 30);

        $configuredMonths = $this->penaltyMonthsFor($lease);
        $billable = min($configuredMonths, $monthsRemaining);

        return round($monthlyRent * $billable, 2);
    }

    /**
     * TCK-3011 (D1) — la date d'effet la plus proche qu'un préavis demandé aujourd'hui peut porter :
     * aujourd'hui plus le préavis du bail. `request()` refuse avant (`notice_too_short`), et refuse une date
     * qui tombe à la fin du bail ou après (`after_end_date`) : {@see GestesDuBail::preavisTientAvantLaFin()}
     * lit la même date pour n'offrir le préavis que s'il en existe une.
     */
    public function premiereDateDEffet(Lease $lease): Carbon
    {
        return now()->startOfDay()->addDays($this->resolveNoticeDays($lease));
    }

    public function resolveNoticeDays(Lease $lease): int
    {
        $value = $lease->notice_period_days;
        if ($value !== null && $value > 0) {
            return (int) $value;
        }

        return self::DEFAULT_NOTICE_DAYS;
    }

    /**
     * TCK-3863 (P333.02) — ce bail peut-il devoir une indemnité de départ ? Sans date de fin, il n'y a pas de mois
     * restant à courir : seul le préavis s'applique. Le calcul, le contrat, la fiche et le dialogue lisent cette seule
     * réponse. Les mois prévus ({@see self::penaltyMonthsFor()}) restent sur le bail : une fin ajoutée ensuite les rend dus.
     */
    public function penaltyApplies(Lease $lease): bool
    {
        return $lease->type !== LeaseType::Sale && $lease->end_date !== null;
    }

    /**
     * VERIF-596 passe 2 (N1, ADR-0042 §1) — l'indemnité que CE bail exécute : celle figée avec son
     * contrat, imprimée et signée. Le réglage de l'agence du bail, sinon le global (TCK-600, verif-600
     * H1), relu au jour de la résiliation, ne vaut que
     * pour un bail antérieur dont la colonne est nulle : sinon un changement de réglage changeait
     * l'indemnité de tous les baux déjà signés, à l'encontre du PDF.
     *
     * TCK-3610 (P300.09, ADR-0148) — une vente n'en a aucune, quoi que porte sa ligne : l'annuler est le seul moyen de
     * libérer le bien.
     */
    public function penaltyMonthsFor(Lease $lease): int
    {
        if ($lease->type === LeaseType::Sale) {
            return 0;
        }

        return $lease->early_termination_penalty_months !== null
            ? (int) $lease->early_termination_penalty_months
            : $this->resolvePenaltyMonths($lease->agency_id); // TCK-600 (verif-600 H1)
    }

    public function resolvePenaltyMonths(?int $agencyId = null): int
    {
        // TCK-600 (verif-600 H1) — le réglage de l'agence du bail, sinon le global.
        // TCK-651 (ADR-0065) — le global et le défaut viennent du catalogue.
        // r6 (signalé par terrain-7) — une ligne d'agence sans valeur valable (`{"value": null}`, `{}`, 0)
        // n'est pas un réglage : le global du catalogue reprend la main, plus la constante. Le plancher
        // est celui du catalogue, jugé par `numericAgencyValue()` (r1 de 65d3142b6) : 0 vaut depuis TCK-2842.
        $value = ScopedSetting::numericAgencyValue(self::SETTING_KEY, $agencyId);
        if ($value === null) {
            $value = app(PlatformSettingService::class)->getValue('lease.early_termination_penalty_months');
        }

        // TCK-2842 — 0 est un réglage (« aucune indemnité ») : le plancher du catalogue est 0. Seule une
        // valeur illisible reprend le défaut.
        if (! is_numeric($value)) {
            return self::SETTING_DEFAULT_MONTHS;
        }

        // TCK-964 (P47.04) — dans la borne du catalogue, pour une ligne écrite avant sa règle.
        return (int) EditablePlatformSettings::clamp(self::SETTING_KEY, (int) $value);
    }

    protected function guardRequestable(Lease $lease): void
    {
        if ($lease->status === LeaseStatus::Terminating) {
            throw ValidationException::withMessages([
                'status' => [__('messages.lease_early_termination_already_in_progress')],
            ])->status(422);
        }

        if (! GestesDuBail::preavisPossible($lease)) {
            throw ValidationException::withMessages([
                'status' => [__('messages.lease_early_termination_status_not_requestable')],
            ])->status(422);
        }
    }

    protected function createPenaltyInvoice(
        Lease $lease,
        User $issuedBy,
        float $penalty,
        CarbonInterface $effective,
        int $notice,
    ): Invoice {
        // Mid-notice deadline gives the tenant a real window to settle before
        // the lease actually ends. Floor at +1 day to avoid same-day issues.
        $halfNotice = max(1, (int) floor($notice / 2));
        $dueDate = $effective->copy()->subDays($halfNotice);
        if ($dueDate->lte(now()->startOfDay())) {
            $dueDate = now()->startOfDay()->addDay();
        }

        // TCK-594 (ADR-0039 §7) — créée directement émise : elle reçoit son numéro tout de suite.
        return app(InvoiceNumberAllocator::class)->allocate(Invoice::create([
            'invoiceable_type' => Lease::class,
            'invoiceable_id' => $lease->id,
            'customer_id' => $lease->tenant_id,
            'issued_by_id' => $issuedBy->id,
            'agency_id' => $lease->agency_id,
            'reference_number' => ReferenceNumberGenerator::invoice(),
            'status' => InvoiceStatus::Sent->value,
            'issue_date' => now()->toDateString(),
            'due_date' => $dueDate->toDateString(),
            'subtotal' => $penalty,
            'tax_rate' => 0,
            'tax_amount' => 0,
            'total_amount' => $penalty,
            'currency' => $lease->currency?->value ?? 'XOF',
            'notes' => __('messages.lease_early_termination_invoice_line', [
                'reference' => $lease->reference_number ?? (string) $lease->id,
                'effective' => $effective->toDateString(),
            ]),
        ]));
    }

    protected function isPenaltyPaid(Lease $lease): bool
    {
        if (! $lease->early_termination_invoice_id) {
            return ((float) ($lease->early_termination_penalty_amount ?? 0)) <= 0.0;
        }

        $invoice = Invoice::find($lease->early_termination_invoice_id);

        return $invoice !== null && $invoice->status === InvoiceStatus::Paid;
    }
}
