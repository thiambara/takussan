<?php

namespace App\Services\Model;

use App\Contracts\Payments\DisbursementDriverContract;
use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\Currency;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PaymentMethod;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutMethodKind;
use App\Models\Enums\PayoutNature;
use App\Models\Enums\PayoutStatus;
use App\Models\Enums\ServiceProviderBillStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\PayoutMethod;
use App\Models\ServiceProviderBill;
use App\Models\User;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payments\InvoiceRefundNote;
use App\Services\Payout\BeneficiaireDuReversement;
use App\Services\Payout\EncaissementDuBailleur;
use App\Services\Payout\FacturesDuBailleur;
use App\Services\Payout\GestesDuReversement;
use App\Services\Payout\PayoutApprovalRule;
use App\Services\Payout\PayoutApprovers;
use App\Services\Payout\PayoutCalculator;
use App\Services\Payout\PayoutClawbacks;
use App\Services\Payout\PayoutCredits;
use App\Services\Payout\PiecesGardees;
use App\Support\SegregationOfDuties;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Les sorties d'argent de l'agence : au bailleur, au prestataire, au locataire (caution).
 *
 * TCK-594 (ADR-0039) — le brut n'est plus une saisie : il se recalcule ici depuis les pièces citées
 * ({@see PayoutCalculator}), qui doivent relever de l'agence de l'émetteur et du bailleur désigné. Un
 * paiement n'est reversé qu'une fois (index uniques des pivots). Trois gestes — préparer, approuver,
 * marquer payé — que {@see SegregationOfDuties} interdit à une même personne de tenir deux fois de
 * suite. Un reversement mobile money ou virement ne se paie que vers une destination vérifiée du
 * bénéficiaire, avec une référence.
 */
class PayoutService
{
    /**
     * Les moyens de paiement qui exigent une destination vérifiée, et la nature de destination que
     * chacun accepte (`null` = toute destination mobile money).
     *
     * @var array<string, list<PayoutMethodKind>|null>
     */
    private const DESTINATION_KINDS = [
        'wave' => [PayoutMethodKind::Wave],
        'orange_money' => [PayoutMethodKind::OrangeMoney],
        'free_money' => [PayoutMethodKind::FreeMoney],
        'mobile_money' => [PayoutMethodKind::Wave, PayoutMethodKind::OrangeMoney, PayoutMethodKind::FreeMoney],
        'bank_transfer' => [PayoutMethodKind::BankTransfer],
    ];

    /** VERIF-594 M-4 — le délai pendant lequel le vérificateur d'une destination ne la paie pas. */
    public const VERIFIER_PAY_DELAY_HOURS = 24;

    public function __construct(
        private readonly PayoutCalculator $calculator,
        private readonly PayoutApprovers $approvers,
        private readonly DisbursementDriverContract $disbursement,
        private readonly PayoutApprovalRule $approvalRule,
        private readonly PayoutClawbacks $clawbacks,
        private readonly PayoutCredits $credits,
    ) {}

    /**
     * Un reversement au bailleur, depuis les pièces citées.
     *
     * @param  array<string,mixed>  $data  lease_payment_ids[], booking_payment_ids[],
     *                                     service_provider_bill_ids[], payout_method_id, period_*,
     *                                     payment_method, scheduled_at, notes, expected_net
     */
    public function create(User $user, User $landlord, array $data): Payout
    {
        $agency = $this->issuingAgency($user, $data);

        // P281.05 (TCK-3475) — les refus de personne, écrits une fois et rendus aussi par la préparation.
        BeneficiaireDuReversement::verifierPour($user, $landlord, $agency);

        $leaseIds = $this->ids($data['lease_payment_ids'] ?? []);
        $bookingIds = $this->ids($data['booking_payment_ids'] ?? []);
        $billIds = $this->ids($data['service_provider_bill_ids'] ?? []);
        // P206.01 — les lignes de loyer dont la PÉNALITÉ réglée est reversée (son éligibilité propre).
        $lateFeeIds = $this->ids($data['late_fee_lease_payment_ids'] ?? []);

        // P355.01, P355.04 — l'indemnité de départ et la part retenue sur la caution, par leur facture réglée.
        $invoiceIds = $this->ids($data['invoice_ids'] ?? []);

        // P351.03 — ce que l'agence doit au bailleur se verse aussi seul : un bailleur sans pièce en attente doit être payé.
        if ($leaseIds === [] && $bookingIds === [] && $billIds === [] && $lateFeeIds === [] && $invoiceIds === []
            && $this->credits->outstanding((int) $agency->id, (int) $landlord->id)->isEmpty()) {
            throw ValidationException::withMessages(['lease_payment_ids' => __('money_out.payout.no_items')]);
        }

        // AC19 — le périmètre se vérifie AVANT toute écriture : rien n'est écrit sur un refus.
        $this->assertItemsInScope($agency, $landlord, $leaseIds, $bookingIds, $billIds);
        $this->assertLateFeesInScope($agency, $landlord, $lateFeeIds);
        $this->assertInvoicesInScope($agency, $landlord, $invoiceIds);
        $destination = $this->destinationOf($data['payout_method_id'] ?? null, $landlord->id)
            ?? $this->defaultVerifiedDestination($landlord->id, (int) $agency->id);

        try {
            // Piège PostgreSQL n° 1 : une violation d'unicité n'est JAMAIS attrapée dans la
            // transaction. Elle la traverse, le rollback a lieu, puis elle devient 409 ici.
            $payout = DB::transaction(fn (): Payout => $this->createLocked(
                $user, $landlord, $agency, $leaseIds, $bookingIds, $billIds, $destination, $data, $lateFeeIds, $invoiceIds,
            ));
        } catch (UniqueConstraintViolationException) {
            abort_code(409, 'payout.already_paid_out');
        }

        $this->notifyApprovers($payout, $agency);

        return $payout->refresh();
    }

    /**
     * TCK-594 (ADR-0039 §8) — payer une facture d'intervention validée : un `Payout`
     * `service_provider`, soumis au même seuil, aux mêmes quatre yeux et à la même destination
     * vérifiée qu'un reversement au bailleur.
     *
     * @param  array<string,mixed>  $data
     */
    public function createForBill(User $user, ServiceProviderBill $bill, array $data): Payout
    {
        SegregationOfDuties::assertDistinct($user, [$bill->provider_id], SegregationOfDuties::STEP_PREPARE);

        $agency = Agency::query()->findOrFail($bill->agency_id);
        $destination = $this->destinationOf($data['payout_method_id'] ?? null, (int) $bill->provider_id)
            ?? $this->defaultVerifiedDestination((int) $bill->provider_id, (int) $agency->id);

        $payout = DB::transaction(function () use ($user, $bill, &$agency, $destination, $data): Payout {
            /** @var ServiceProviderBill $locked */
            $locked = ServiceProviderBill::query()->whereKey($bill->id)->lockForUpdate()->firstOrFail();

            if ($locked->status !== ServiceProviderBillStatus::Validated) {
                abort_code(422, 'service_provider_bill.not_payable');
            }
            // TCK-2270 (P224.01) — relue sous le verrou de la facture : une intervention contestée ou
            // annulée ne paie pas son prestataire.
            abort_code_unless($locked->requestIsBillable(), 422, 'service_provider_bill.request_not_completed');

            $live = Payout::query()
                ->where('service_provider_bill_id', $locked->id)
                ->whereIn('status', array_map(fn (PayoutStatus $s) => $s->value, PayoutStatus::holdingItems()))
                ->exists();
            abort_code_if($live, 409, 'service_provider_bill.already_in_payout');

            // VERIF-594 m-3 — une facture antérieure à l'arrondi de l'observateur garde ses décimales :
            // le prestataire reçoit ce que le bailleur paie, à l'unité de la devise.
            $amount = round((float) $locked->amount, Currency::decimalPlacesOf($locked->currency), PHP_ROUND_HALF_UP);
            // VERIF-594 M-1 — le cumul vers ce prestataire se lit sous le verrou de la ligne agence.
            $agency = $this->lockAgency($agency);

            return Payout::create([
                'service_provider_bill_id' => $locked->id,
                'agency_id' => $agency->id,
                'landlord_id' => $locked->provider_id,
                'payee_role' => PayeeRole::ServiceProvider->value,
                'issued_by_id' => $user->id,
                'reference_number' => ReferenceNumberGenerator::payout(),
                'status' => $this->initialStatus($agency, $amount, $locked->currency, $data['scheduled_at'] ?? null, PayeeRole::ServiceProvider, (int) $locked->provider_id)->value,
                'gross_amount' => $amount,
                'commission_amount' => 0,
                'net_amount' => $amount,
                'currency' => $locked->currency?->value ?? 'XOF',
                'payment_method' => $data['payment_method'] ?? null,
                'payout_method_id' => $destination?->id,
                'scheduled_at' => $data['scheduled_at'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);
        });

        $this->notifyApprovers($payout, $agency);

        return $payout->refresh();
    }

    /**
     * TCK-594 (ADR-0039 §4) — le second geste. Il n'est permis que depuis `awaiting_approval` : il
     * ne se rejoue pas. Le net approuvé est figé ; un paiement dont le net aurait changé est refusé.
     * La destination l'est aussi (VERIF-594 M-4) : son identifiant, sa forme masquée — celle que
     * l'approbateur a lue — et l'empreinte de son numéro.
     */
    public function approve(Payout $payout, User $actor, mixed $payoutMethodId = null): Payout
    {
        DB::transaction(function () use ($payout, $actor, $payoutMethodId): void {
            /** @var Payout $locked */
            $locked = Payout::query()->whereKey($payout->id)->lockForUpdate()->firstOrFail();

            abort_code_unless(GestesDuReversement::approuvable($locked), 422, 'payout.not_awaiting_approval');
            $this->assertItemsStillPaid($locked);

            SegregationOfDuties::assertDistinct(
                $actor,
                [$locked->issued_by_id, $locked->beneficiaryUserId()],
                SegregationOfDuties::STEP_APPROVE,
            );

            // VERIF-594 N-1 — l'approbateur peut fixer (ou remplacer) la destination en approuvant :
            // sans elle, un reversement approuvé ne se payait plus qu'en espèces ou par chèque. Il ne
            // cite qu'une destination du bénéficiaire vérifiée pour l'agence ; elle entre dans
            // l'empreinte figée.
            // TCK-4008 — à net nul, rien ne part : aucune destination ne se fige, citée ou prévue.
            $cited = $payoutMethodId !== null && $payoutMethodId !== '';
            $destination = match (true) {
                GestesDuReversement::sansVersement($locked) => null,
                $cited => $this->approvableDestination($locked, (int) $payoutMethodId),
                default => $locked->payout_method_id !== null ? PayoutMethod::withTrashed()->find($locked->payout_method_id) : null,
            };

            // VERIF-594 passe 5, P5-1 — la destination figée est vérifiée pour l'agence, citée ou non :
            // celle citée à la préparation n'était contrôlée que pour son titulaire, si bien que
            // l'approbateur pouvait l'approuver, PUIS la vérifier lui-même — l'ordre des gestes
            // contournait P3-3 et P4-3. Sans destination (espèces, chèque), rien à vérifier.
            abort_code_if(
                $destination !== null && ! $destination->isVerifiedFor((int) $locked->agency_id),
                422,
                'payout.unverified_destination',
            );

            // VERIF-594 passe 3, P3-3 — l'approbateur qui FIXE une destination ne l'a pas vérifiée
            // lui-même dans les 24 h : sinon il vérifie un numéro neuf, le fixe, et plus personne ne le
            // revoit avant le payeur. La même règle que pour le payeur (M-4), appliquée au second geste.
            // Passe 4, P4-3 : la destination fixée, citée ou prise à la préparation — approuver sans
            // rien citer fixe celle du reversement tout autant.
            abort_code_if(
                $this->freshlyVerifiedBy($locked, $destination, $actor),
                403,
                'payout.approver_verified_destination_recently',
            );

            $locked->update([
                'payout_method_id' => $destination?->id,
                'status' => $locked->scheduled_at !== null ? PayoutStatus::Scheduled : PayoutStatus::Pending,
                'approved_by_id' => $actor->id,
                'approved_at' => now(),
                'metadata' => array_merge($locked->metadata ?? [], [
                    'approved_net_amount' => (string) $locked->net_amount,
                    'approved_payout_method_id' => $destination?->id,
                    'approved_destination_masked' => $destination?->masked_identifier,
                    'approved_destination_fingerprint' => $destination?->fingerprint(),
                ]),
            ]);
        });

        return $payout->refresh();
    }

    /**
     * Le troisième geste : l'argent est parti. Référence obligatoire hors espèces, destination
     * vérifiée du bénéficiaire pour le mobile money et le virement, payeur ≠ approbateur.
     *
     * @param  array<string,mixed>  $data
     */
    public function markProcessed(Payout $payout, array $data, User $actor): Payout
    {
        $heldForApproval = DB::transaction(function () use ($payout, $data, $actor): bool {
            /** @var Payout $locked */
            $locked = Payout::query()->whereKey($payout->id)->lockForUpdate()->firstOrFail();

            abort_code_if($locked->status === PayoutStatus::AwaitingApproval, 422, 'payout.awaiting_approval');
            abort_code_unless(GestesDuReversement::payable($locked), 422, 'payout.cannot_process');
            $this->assertItemsStillPaid($locked);

            SegregationOfDuties::assertDistinct(
                $actor,
                [$locked->approved_by_id, $locked->beneficiaryUserId()],
                SegregationOfDuties::STEP_PAY,
            );

            // TCK-3465 (P283.04, ADR-0039 §4) — jamais approuvé, et le seuil du moment l'exige : il attend une
            // seconde main. Le refus se lève APRÈS la transaction, qui l'annulerait.
            if ($this->approvalRule->requiresApprovalNow($locked)) {
                $locked->update([
                    'status' => PayoutStatus::AwaitingApproval,
                    // Son attente commence ici, pas à sa création (`RemindDuePayouts::toApprove`).
                    'metadata' => array_merge($locked->metadata ?? [], ['awaiting_approval_since' => now()->toDateTimeString()]),
                ]);

                return true;
            }

            $approvedNet = $locked->metadata['approved_net_amount'] ?? null;
            abort_code_if(
                $locked->approved_by_id !== null && $approvedNet !== null
                    && round((float) $approvedNet, 2) !== round((float) $locked->net_amount, 2),
                422,
                'payout.amount_changed_since_approval',
            );

            $versement = GestesDuReversement::sansVersement($locked)
                // TCK-4008 — net nul : un moyen, une référence ou une destination, prévus ou envoyés, ne s'écrivent pas.
                ? ['transaction_id' => null, 'payment_method' => null, 'payout_method_id' => null]
                : $this->versement($locked, $data, $actor);

            $locked->update([
                'status' => PayoutStatus::Completed,
                'processed_at' => $data['processed_at'] ?? now(),
                'processed_by_id' => $actor->id,
                'notes' => isset($data['notes']) && trim((string) $data['notes']) !== '' ? $data['notes'] : $locked->notes,
                ...$versement,
            ]);

            // VERIF-594 passe 3, P3-2 — la caution rendue solde SA ligne `deposit_refund` du bail.
            $restitution = $this->depositRefundLine($locked);
            $restitution?->update(['status' => PaymentStatus::Paid, 'paid_at' => $locked->processed_at]);
            // TCK-4090 — ce que le bailleur avait reçu lui-même et que l'agence vient de rendre se reprend sur ses versements.
            if ($restitution !== null) {
                $retenu = (float) (Invoice::query()->whereKey($locked->metadata['invoice_id'] ?? null)->value('total_amount') ?? 0);
                app(EncaissementDuBailleur::class)->cautionRendueParLAgence($restitution->lease, (float) $restitution->amount + $retenu, $locked->processed_at);
            }

            if ($locked->payee_role === PayeeRole::ServiceProvider && $locked->service_provider_bill_id !== null) {
                ServiceProviderBill::query()->whereKey($locked->service_provider_bill_id)
                    ->update(['status' => ServiceProviderBillStatus::Paid->value]);
            }

            return false;
        });

        $payout->refresh();
        if ($heldForApproval) {
            $this->notifyApprovers($payout, Agency::query()->findOrFail($payout->agency_id));
            abort_code(422, 'payout.awaiting_approval');
        }
        $this->notifyBeneficiary($payout, NotificationCode::PayoutProcessed, [
            'transaction' => $payout->transaction_id,
            'destination' => $payout->metadata['destination_masked'] ?? null,
        ]);

        return $payout;
    }

    /**
     * L'argent qui part : moyen, référence, destination vérifiée, et ce que le décaissement en garde.
     *
     * @param  array<string,mixed>  $data
     * @return array<string,mixed>
     */
    private function versement(Payout $locked, array $data, User $actor): array
    {
        $method = $this->paymentMethodOf($data['payment_method'] ?? null, $locked);
        abort_code_if($method === null, 422, 'payout.payment_method_required');

        $reference = isset($data['transaction_id']) ? trim((string) $data['transaction_id']) : '';
        abort_code_if($method !== PaymentMethod::Cash && $reference === '', 422, 'payout.reference_required');

        $destination = $this->verifiedDestination($locked, $method, $data['payout_method_id'] ?? null);
        $this->assertApprovedDestination($locked, $destination);
        $this->assertNotFreshlyVerifiedBy($locked, $destination, $actor);

        return [
            'transaction_id' => $reference !== '' ? $reference : $locked->transaction_id,
            'payment_method' => $method,
            'payout_method_id' => $destination?->id ?? $locked->payout_method_id,
            'metadata' => array_merge(
                $locked->metadata ?? [],
                $this->disbursement->disburse($locked, $destination, $reference !== '' ? $reference : null),
            ),
        ];
    }

    /**
     * @param  array<string,mixed>  $data
     */
    public function markFailed(Payout $payout, array $data, ?User $actor = null): Payout
    {
        $reason = isset($data['failed_reason']) ? trim((string) $data['failed_reason']) : '';

        // VERIF-594 M-5 — le statut se juge sur la ligne VERROUILLÉE, comme `markProcessed` : jugé
        // sur le modèle lié, un échec concurrent d'un paiement écrasait `completed` et détachait les
        // pièces, qui redevenaient reversables (double paiement).
        DB::transaction(function () use ($payout, $reason, $actor): void {
            /** @var Payout $locked */
            $locked = Payout::query()->whereKey($payout->id)->lockForUpdate()->firstOrFail();

            abort_code_if($locked->status === PayoutStatus::AwaitingApproval, 422, 'payout.awaiting_approval');
            abort_code_unless(GestesDuReversement::echouable($locked), 422, 'payout.cannot_fail');
            abort_code_if($reason === '', 422, 'payout.failure_reason_required');

            $previous = $locked->status;
            $locked->update([
                'status' => PayoutStatus::Failed,
                'failed_reason' => $reason,
            ]);
            $this->detachItems($locked);
            $this->releaseDeposit($locked, $previous, 'failed', $actor);
        });

        $payout->refresh();
        $this->notifyBeneficiary($payout, NotificationCode::PayoutFailed, ['reason' => $payout->failed_reason]);

        return $payout;
    }

    /** TCK-2922 — `$reason` : le motif du refus (« Refuser » en ligne), gardé dans `metadata.cancel_reason`. */
    public function cancel(Payout $payout, ?User $actor = null, ?string $reason = null): Payout
    {
        // VERIF-594 M-5 — jugé sous verrou, comme `markFailed`.
        DB::transaction(function () use ($payout, $actor, $reason): void {
            /** @var Payout $locked */
            $locked = Payout::query()->whereKey($payout->id)->lockForUpdate()->firstOrFail();

            abort_code_unless(GestesDuReversement::annulable($locked), 422, 'payout.cannot_cancel');

            $previous = $locked->status;
            $locked->update(['status' => PayoutStatus::Cancelled]
                // TCK-2922 — le motif du refus, à côté des autres marques du reversement.
                + ($reason !== null ? ['metadata' => array_merge($locked->metadata ?? [], ['cancel_reason' => $reason])] : []));
            $this->detachItems($locked);
            $this->releaseDeposit($locked, $previous, 'cancelled', $actor);
        });

        return $payout->refresh();
    }

    /**
     * @param  list<int>  $leaseIds
     * @param  list<int>  $bookingIds
     * @param  list<int>  $billIds
     * @param  array<string,mixed>  $data
     * @param  list<int>  $lateFeeIds  P206.01 — les lignes dont la pénalité réglée est reversée
     * @param  list<int>  $invoiceIds  P355.01, P355.04 — les factures du bailleur ({@see FacturesDuBailleur})
     */
    private function createLocked(
        User $user,
        User $landlord,
        Agency $agency,
        array $leaseIds,
        array $bookingIds,
        array $billIds,
        ?PayoutMethod $destination,
        array $data,
        array $lateFeeIds = [],
        array $invoiceIds = [],
    ): Payout {
        // ADR-0039 §3 — le point de sérialisation est la LIGNE PARENT (bail, réservation), jamais un
        // `lockForUpdate()` sur un agrégat (piège PostgreSQL n° 2). L'ordre des verrous est fixe.
        // P206.01 — la pénalité se verrouille comme une pièce, par son bail.
        $leasePayments = LeasePayment::query()->whereIn('id', array_merge($leaseIds, $lateFeeIds))->get();
        $leaseIdsOfInvoices = Invoice::query()->whereIn('id', $invoiceIds)->pluck('invoiceable_id');
        Lease::query()->whereIn('id', $leasePayments->pluck('lease_id')->concat($leaseIdsOfInvoices)->unique()->sort()->values())
            ->orderBy('id')->lockForUpdate()->get(['id']);
        $bookingPayments = BookingPayment::query()->whereIn('id', $bookingIds)->get();
        Booking::query()->whereIn('id', $bookingPayments->pluck('booking_id')->unique()->sort()->values())
            ->orderBy('id')->lockForUpdate()->get(['id']);
        $bills = ServiceProviderBill::query()->whereIn('id', $billIds)->orderBy('id')->lockForUpdate()->get();
        // P355.01 — la facture se verrouille elle-même : la remettre à payer ne prend que sa ligne.
        Invoice::query()->whereIn('id', $invoiceIds)->orderBy('id')->lockForUpdate()->get(['id']);
        // TCK-2151 (ADR-0039, amendement du 2026-10-24, point 2.5) — les reprises encore dues de ce
        // bailleur, verrouillées après les pièces et avant la ligne agence, qui reste la dernière.
        $outstanding = $this->clawbacks->outstanding((int) $agency->id, (int) $landlord->id, lock: true);
        $credits = $this->credits->outstanding((int) $agency->id, (int) $landlord->id, lock: true);
        // VERIF-594 M-1 — la ligne agence en DERNIER (les pièces d'abord, comme la caution rendue) :
        // le cumul des nets non approuvés vers ce bailleur se lit sous son verrou.
        $agency = $this->lockAgency($agency);

        // TCK-1158 (P76.03) — `assertItemsInScope()` a lu le statut hors transaction : une pièce
        // remboursée depuis ne se reverse pas. Relu sous les verrous des lignes parentes.
        $leasePayments = LeasePayment::query()->whereIn('id', $leaseIds)->get();
        $reversables = LeasePayment::query()->whereIn('lease_payments.id', $leaseIds)->where(fn ($q) => $this->calculator->whereReversable($q))->pluck('id')->all();
        $bookingPayments = BookingPayment::query()->whereIn('id', $bookingIds)->get();
        foreach ($leasePayments as $payment) {
            if ($payment->status !== PaymentStatus::Paid || $payment->received_by_landlord || ! in_array($payment->id, $reversables, true)) {
                $this->ineligibleItem('lease_payment_ids', (int) $payment->id);
            }
        }
        foreach ($bookingPayments as $payment) {
            if ($payment->status !== PaymentStatus::Paid || $payment->received_by_landlord) {
                $this->ineligibleItem('booking_payment_ids', (int) $payment->id);
            }
        }
        // TCK-2154 (P200.02) — relu sous le verrou des réservations : une fermeture passée entre-temps.
        $this->assertNotHeldForRefund($bookingIds);
        // TCK-2270 (P224.01) — relue sous son verrou : une facture annulée par la contestation de son
        // intervention, ou dont le travail n'est plus rendu, ne s'impute pas.
        foreach ($bills as $bill) {
            if (! $this->billImputable($bill)) {
                $this->ineligibleItem('service_provider_bill_ids', (int) $bill->id);
            }
        }

        // P206.01 — la pénalité relue sous le verrou de son bail : encore réglée, et pas déjà prise.
        $lateFees = LeasePayment::query()
            ->whereIn('lease_payments.id', $lateFeeIds)
            ->where(fn ($q) => $this->calculator->whereLateFeeSettled($q))
            ->get();
        foreach (array_diff($lateFeeIds, $lateFees->modelKeys()) as $id) {
            $this->ineligibleItem('late_fee_lease_payment_ids', (int) $id);
        }
        abort_code_if($lateFees->contains(fn (LeasePayment $fee): bool => $fee->late_fee_payout_id !== null), 409, 'payout.already_paid_out');

        $invoices = FacturesDuBailleur::reglees()->whereIn('invoices.id', $invoiceIds)->with('invoiceable')->get();
        foreach (array_diff($invoiceIds, $invoices->modelKeys()) as $id) {
            $this->ineligibleItem('invoice_ids', (int) $id);
        }
        abort_code_if($invoices->contains(fn (Invoice $invoice): bool => $invoice->landlord_payout_id !== null), 409, 'payout.already_paid_out');

        // Relu sous verrou : une pièce reversée entre la vérification et le verrou rend 409. La
        // course que ce test ne voit pas, l'index unique la refuse — et elle devient 409 aussi.
        $alreadyOut = ($leaseIds !== [] && DB::table('payout_lease_payment')->whereIn('lease_payment_id', $leaseIds)->exists())
            || ($bookingIds !== [] && DB::table('payout_booking_payment')->whereIn('booking_payment_id', $bookingIds)->exists())
            || $bills->contains(fn (ServiceProviderBill $bill) => $bill->imputed_payout_id !== null);
        abort_code_if($alreadyOut, 409, 'payout.already_paid_out');

        $computation = $this->calculator->compute(
            $agency,
            $leasePayments->load(PayoutCalculator::BAIL),
            $bookingPayments->load('booking:id,reference_number,property_id'),
            $bills,
            [],
            $lateFees->load(PayoutCalculator::BAIL),
            [],
            $invoices,
        );
        $totals = $computation['totals'];
        // TCK-2151 (point 2.6) — `net_negative` ne juge que le net AVANT reprise. La reprise s'impute
        // à hauteur de ce net, de la plus ancienne à la plus récente ; le reliquat passe au suivant.
        // P351.03 (ADR-0159, point 5) — ce que l'agence doit au bailleur s'ajoute, sur sa propre ligne, avant la reprise.
        $credited = round((float) $credits->sum('amount'), 2);
        $avantReprise = round($totals['net'] + $credited, 2);
        abort_code_if($avantReprise < 0, 422, 'payout.net_negative');
        ['imputations' => $imputations, 'clawback' => $clawedBack, 'net' => $net] = $this->clawbacks->applyTo($outstanding, $avantReprise, $computation['currency']);
        // P283.03 (TCK-3481 ; ADR-0039, amendement du 2026-12-24, point 3) — recalculé sous les verrous : un net qui
        // n'est plus celui que l'agent a lu ne s'écrit pas, il se relit.
        abort_code_if(isset($data['expected_net']) && round((float) $data['expected_net'], 2) !== round($net, 2), 409, 'payout.net_changed');

        $paidAt = $leasePayments->pluck('paid_at')->concat($bookingPayments->pluck('paid_at'))
            ->concat($lateFees->pluck('late_fee_paid_at'))->concat($invoices->pluck('paid_at'))->filter();
        $leaseOrigin = $bookingPayments->isEmpty() ? $leasePayments->pluck('lease_id')->concat($lateFees->pluck('lease_id'))->concat($invoices->pluck('invoiceable_id'))->unique() : collect();
        $bookingOrigin = $leasePayments->isEmpty() && $lateFees->isEmpty() && $invoices->isEmpty() ? $bookingPayments->pluck('booking_id')->unique() : collect();

        // TCK-2909 — acompte ou solde DU MOIS, jugé ici, sous les verrous des pièces : reste-t-il, après
        // celles que ce reversement porte, un encaissement reversable de ce bailleur dans cette agence
        // (la règle de la préparation, {@see PayoutCalculator}) encaissé au plus tard à la fin du mois
        // de la période du reversement ? Un loyer d'octobre ne fait pas du reversement de septembre un
        // acompte. Les pénalités de retard n'y comptent pas (comme `PiecesNonReversees`). Écrite une
        // fois, jamais recalculée.
        $periodEnd = $data['period_end'] ?? $this->dateOf($paidAt->max());
        $monthEnd = $periodEnd !== null ? Carbon::parse($periodEnd)->endOfMonth() : null;
        $nature = $this->calculator->leasePayments((int) $agency->id, (int) $landlord->id, null, $monthEnd)->whereNotIn('lease_payments.id', $leaseIds)->exists()
            || $this->calculator->bookingPayments((int) $agency->id, (int) $landlord->id, null, $monthEnd)->whereNotIn('booking_payments.id', $bookingIds)->exists()
            ? PayoutNature::Advance : PayoutNature::Balance;

        $payout = Payout::create([
            // L'origine : un seul bail (resp. réservation) → sa colonne ; sinon les pivots la portent.
            'lease_id' => $leaseOrigin->count() === 1 ? $leaseOrigin->first() : null,
            'booking_id' => $bookingOrigin->count() === 1 ? $bookingOrigin->first() : null,
            'agency_id' => $agency->id,
            'landlord_id' => $landlord->id,
            'payee_role' => PayeeRole::Landlord->value,
            'nature' => $nature->value,
            'issued_by_id' => $user->id,
            'reference_number' => ReferenceNumberGenerator::payout(),
            'status' => $this->initialStatus($agency, $net, $agency->currency, $data['scheduled_at'] ?? null, PayeeRole::Landlord, (int) $landlord->id)->value,
            'period_start' => $data['period_start'] ?? $this->dateOf($paidAt->min()),
            'period_end' => $periodEnd,
            'gross_amount' => $totals['gross'],
            'commission_amount' => $totals['commission'],
            'fees_amount' => $totals['fees'] > 0 ? $totals['fees'] : null,
            'clawback_amount' => $clawedBack > 0 ? $clawedBack : null,
            'credit_amount' => $credited > 0 ? $credited : null,
            'net_amount' => $net,
            'currency' => $computation['currency'],
            'payment_method' => $data['payment_method'] ?? null,
            'payout_method_id' => $destination?->id,
            'scheduled_at' => $data['scheduled_at'] ?? null,
            'notes' => $data['notes'] ?? null,
        ]);

        // P177.01 et P177.02 (TCK-2017) — chaque pièce garde ce que le reversement en a pris :
        // montant retenu, taux et commission. Le relevé de gérance relit ce taux, pas celui du jour.
        if ($leaseIds !== []) {
            $payout->leasePayments()->attach($this->lineCopies($computation['lines']['lease_payments']));
        }
        if ($bookingIds !== []) {
            $payout->bookingPayments()->attach($this->lineCopies($computation['lines']['booking_payments']));
        }
        if ($billIds !== []) {
            ServiceProviderBill::query()->whereIn('id', $billIds)->update(['imputed_payout_id' => $payout->id]);
        }
        // P206.01 (ADR-0039, amendement du 2026-10-24, point 6) — la pénalité prise, et sa copie
        // figée, comme le pivot d'une pièce (TCK-2017). Écrite sans événement de modèle : c'est la
        // pièce du reversement, pas un geste sur le loyer.
        foreach ($computation['lines']['late_fees'] as $line) {
            DB::table('lease_payments')->where('id', (int) $line['id'])->whereNull('late_fee_payout_id')->update([
                'late_fee_payout_id' => $payout->id,
                'late_fee_payout_amount' => $line['amount'],
                'late_fee_payout_commission_rate' => $line['commission_rate'],
                'late_fee_payout_commission_amount' => $line['commission'],
            ]);
        }
        foreach ($computation['lines']['lease_invoices'] as $line) {
            DB::table('invoices')->where('id', (int) $line['id'])->whereNull('landlord_payout_id')->update([
                'landlord_payout_id' => $payout->id,
                'landlord_payout_amount' => $line['amount'],
                'landlord_payout_commission_rate' => $line['commission_rate'],
                'landlord_payout_commission_amount' => $line['commission'],
            ]);
        }
        $this->clawbacks->impute($payout, $imputations);
        $this->credits->attach($payout, $credits);

        return $payout;
    }

    /**
     * @param  list<array<string,mixed>>  $lines  les lignes de {@see PayoutCalculator::compute()}
     * @return array<int, array{amount: float, commission_rate: float, commission_amount: float}>
     */
    private function lineCopies(array $lines): array
    {
        $copies = [];
        foreach ($lines as $line) {
            $copies[(int) $line['id']] = [
                'amount' => $line['amount'],
                'commission_rate' => $line['commission_rate'],
                'commission_amount' => $line['commission'],
            ];
        }

        return $copies;
    }

    /**
     * L'agence au nom de laquelle on verse : celle du profil actif. Le super-admin la désigne
     * (`agency_id`) — c'est lui qui l'emporte sur le profil qu'il tiendrait par ailleurs ; pour
     * tout autre, `agency_id` est ignoré.
     *
     * @param  array<string,mixed>  $data
     */
    private function issuingAgency(User $user, array $data): Agency
    {
        $agencyId = $user->agitEnConsole() && isset($data['agency_id'])
            ? (int) $data['agency_id']
            : $user->agency_id;

        abort_code_if($agencyId === null, 403, 'payout.agency_required');

        return Agency::query()->findOrFail($agencyId);
    }

    /**
     * TCK-594 (AC19) — chaque pièce citée relève de l'agence ET du bailleur, et c'est un encaissement
     * reversable. Une pièce inconnue est traitée comme étrangère : on ne dit pas qu'elle n'existe pas.
     *
     * @param  list<int>  $leaseIds
     * @param  list<int>  $bookingIds
     * @param  list<int>  $billIds
     */
    private function assertItemsInScope(Agency $agency, User $landlord, array $leaseIds, array $bookingIds, array $billIds): void
    {
        $reversables = LeasePayment::query()->whereIn('lease_payments.id', $leaseIds)->where(fn ($q) => $this->calculator->whereReversable($q))->pluck('id')->all();
        $leasePayments = LeasePayment::query()->with('lease:id,agency_id,landlord_id,held_by_agency')->whereIn('id', $leaseIds)->get()->keyBy('id');
        foreach ($leaseIds as $id) {
            $payment = $leasePayments->get($id);
            if ($payment === null || $payment->lease === null
                || (int) $payment->lease->agency_id !== (int) $agency->id
                || (int) $payment->lease->landlord_id !== (int) $landlord->id
                || ! PiecesGardees::reversableA($landlord, (int) $agency->id, $payment->lease)) {
                $this->foreignItem('lease_payment_ids', $id);
            }
            if ($payment->status !== PaymentStatus::Paid || $payment->received_by_landlord || ! in_array($id, $reversables, true)) {
                $this->ineligibleItem('lease_payment_ids', $id);
            }
        }

        $bookingTypes = array_map(fn ($t) => $t->value, PayoutCalculator::BOOKING_TYPES);
        $bookingPayments = BookingPayment::query()->with([
            'booking:id,agency_id,property_id',
            // TCK-3247 — le bien supprimé compris, comme la préparation : ses encaissements restent dus à son bailleur.
            'booking.property' => fn ($q) => $q->withTrashed()->select(['id', 'user_id', 'held_by_agency']),
        ])
            ->whereIn('id', $bookingIds)->get()->keyBy('id');
        foreach ($bookingIds as $id) {
            $payment = $bookingPayments->get($id);
            if ($payment === null || $payment->booking === null
                || (int) $payment->booking->agency_id !== (int) $agency->id
                || (int) $payment->booking->property?->user_id !== (int) $landlord->id
                || ! PiecesGardees::reversableA($landlord, (int) $agency->id, $payment->booking->property)) {
                $this->foreignItem('booking_payment_ids', $id);
            }
            if ($payment->status !== PaymentStatus::Paid || $payment->received_by_landlord || ! in_array($payment->payment_type?->value, $bookingTypes, true)) {
                $this->ineligibleItem('booking_payment_ids', $id);
            }
        }

        // TCK-2064 (P178.01) — une pièce encaissée par la plateforme ne se reverse qu'une fois son
        // `PlatformPayout` payé (hors agence `individual`) : la préparation ne la propose pas.
        $this->assertNotAwaitingPlatform($agency, LeasePayment::query(), $leaseIds, 'lease_payment_ids');
        $this->assertNotAwaitingPlatform($agency, BookingPayment::query(), $bookingIds, 'booking_payment_ids');
        // TCK-2154 (P200.02) — un acompte à rembourser au client ne se reverse pas au bailleur.
        $this->assertNotHeldForRefund($bookingIds);

        $bills = ServiceProviderBill::query()
            ->with(['property' => fn ($q) => $q->withTrashed()->select(['id', 'user_id', 'held_by_agency'])])->whereIn('id', $billIds)->get()->keyBy('id');
        foreach ($billIds as $id) {
            $bill = $bills->get($id);
            if ($bill === null
                || (int) $bill->agency_id !== (int) $agency->id
                || (int) $bill->property?->user_id !== (int) $landlord->id
                || ! PiecesGardees::reversableA($landlord, (int) $agency->id, $bill->property)) {
                $this->foreignItem('service_provider_bill_ids', $id);
            }
            if (! $this->billImputable($bill)) {
                $this->ineligibleItem('service_provider_bill_ids', $id);
            }
        }
    }

    /**
     * Une facture d'intervention s'impute au bailleur refacturable, validée ou payée, et pour un
     * travail rendu (TCK-2270, P224.01) : le prédicat de {@see PayoutCalculator::rechargeableBills()}.
     */
    private function billImputable(ServiceProviderBill $bill): bool
    {
        return $bill->rechargeable_to_landlord
            // TCK-2911 (ADR-0120 § 4) — la liste posée une fois sur le modèle.
            && in_array($bill->status, ServiceProviderBill::CHARGED_TO_LANDLORD_STATUSES, true)
            && $bill->requestIsBillable();
    }

    /**
     * P206.01 — la pénalité citée est celle d'une ligne de ce bailleur dans cette agence, réglée
     * (le prédicat de {@see PayoutCalculator::lateFees()}), et pas en attente de la plateforme.
     * Déjà prise : la relecture sous verrou rend 409, comme pour une pièce.
     *
     * @param  list<int>  $lateFeeIds
     */
    private function assertLateFeesInScope(Agency $agency, User $landlord, array $lateFeeIds): void
    {
        if ($lateFeeIds === []) {
            return;
        }

        $rows = LeasePayment::query()->with('lease:id,agency_id,landlord_id,held_by_agency')->whereIn('id', $lateFeeIds)->get()->keyBy('id');
        foreach ($lateFeeIds as $id) {
            $row = $rows->get($id);
            if ($row === null || $row->lease === null
                || (int) $row->lease->agency_id !== (int) $agency->id
                || (int) $row->lease->landlord_id !== (int) $landlord->id
                || ! PiecesGardees::reversableA($landlord, (int) $agency->id, $row->lease)) {
                $this->foreignItem('late_fee_lease_payment_ids', $id);
            }
        }

        $settled = LeasePayment::query()->whereIn('lease_payments.id', $lateFeeIds)
            ->where(fn ($q) => $this->calculator->whereLateFeeSettled($q))
            ->get();
        $eligible = $this->calculator->exceptLateFeesAwaitingPlatform($settled, $agency)->modelKeys();
        foreach ($lateFeeIds as $id) {
            if (! in_array($id, $eligible, true)) {
                $this->ineligibleItem('late_fee_lease_payment_ids', $id);
            }
        }
    }

    /**
     * P355.01, P355.04 — la facture citée est celle d'un bail de ce bailleur dans cette agence, réglée, et encaissée par
     * l'agence. Déjà prise : la relecture sous verrou rend 409.
     *
     * @param  list<int>  $invoiceIds
     */
    private function assertInvoicesInScope(Agency $agency, User $landlord, array $invoiceIds): void
    {
        if ($invoiceIds === []) {
            return;
        }

        $theirs = $this->calculator->leaseInvoices((int) $agency->id, (int) $landlord->id, null, null, false)->whereIn('invoices.id', $invoiceIds)->get()->keyBy('id');
        $eligible = $this->calculator->exceptInvoicesAwaitingPlatform(FacturesDuBailleur::reglees()->whereIn('invoices.id', $invoiceIds), $agency)->get()->modelKeys();
        foreach ($invoiceIds as $id) {
            $lease = $theirs->get($id)?->invoiceable;
            if (! $lease instanceof Lease || ! PiecesGardees::reversableA($landlord, (int) $agency->id, $lease)) {
                $this->foreignItem('invoice_ids', $id);
            }
            if (! in_array($id, $eligible, true)) {
                $this->ineligibleItem('invoice_ids', $id);
            }
        }
    }

    private function foreignItem(string $field, int $id): never
    {
        throw ValidationException::withMessages([$field => __('money_out.payout.foreign_item', ['id' => $id])]);
    }

    /**
     * TCK-1158 (P76.03) — le net est figé à la préparation : une pièce rattachée qui n'est plus
     * `paid` depuis (remboursée, le plus souvent) ferait verser au bailleur de l'argent rendu au
     * locataire. Le reversement s'annule, et se prépare à nouveau.
     */
    private function assertItemsStillPaid(Payout $payout): void
    {
        $changed = $payout->leasePayments()->where('lease_payments.status', '!=', PaymentStatus::Paid->value)->exists()
            // P362.02 (ADR-0174, point 6) — une vente annulée, ou un bien qui n'est plus « Vendu » : l'argent est à l'acheteur.
            || $payout->leasePayments()->whereNot(fn ($q) => $this->calculator->whereReversable($q))->exists()
            || $payout->bookingPayments()->where('booking_payments.status', '!=', PaymentStatus::Paid->value)->exists()
            || Invoice::query()->where('landlord_payout_id', $payout->id)->where('status', '!=', InvoiceStatus::Paid->value)->exists();

        abort_code_if($changed || $this->refundedSincePreparation($payout), 422, 'payout.items_changed');
    }

    /**
     * TCK-1214 (P76.02) — un remboursement partiel laisse la pièce `paid` : il ne se voit qu'au brut.
     * Le brut des pièces, relu à `montant − refund_amount` comme `PayoutCalculator`, ne retombe plus
     * sur celui de la préparation. Lu seulement quand une pièce porte un remboursement.
     */
    private function refundedSincePreparation(Payout $payout): bool
    {
        $leases = $payout->leasePayments()->get(['lease_payments.amount', 'lease_payments.refund_amount']);
        $bookings = $payout->bookingPayments()->get(['booking_payments.amount', 'booking_payments.refund_amount']);
        // P206.01 et P206.04 — la pénalité prise par ce reversement est une ligne de son brut, et sa
        // part rendue depuis la préparation se voit comme celle d'une pièce.
        $lateFees = LeasePayment::query()->where('late_fee_payout_id', $payout->id)->get(['late_fee_amount', 'late_fee_refund_amount']);
        $invoices = Invoice::query()->where('landlord_payout_id', $payout->id)->get();
        $items = $leases->concat($bookings);
        if (! $items->contains(fn ($item): bool => (float) ($item->refund_amount ?? 0) > 0)
            && ! $lateFees->contains(fn ($fee): bool => (float) ($fee->late_fee_refund_amount ?? 0) > 0)
            && ! $invoices->contains(fn (Invoice $invoice): bool => InvoiceRefundNote::of($invoice->metadata) !== null)) {
            return false;
        }

        $gross = $items->sum(fn ($item): float => max(0.0, (float) $item->amount - (float) ($item->refund_amount ?? 0)))
            + $lateFees->sum(fn ($fee): float => max(0.0, (float) $fee->late_fee_amount - (float) ($fee->late_fee_refund_amount ?? 0)))
            + $invoices->sum(fn (Invoice $invoice): float => FacturesDuBailleur::gardee($invoice));

        return Currency::roundAmount($gross, $payout->currency) < (float) $payout->gross_amount;
    }

    /**
     * @param  Builder<LeasePayment>|Builder<BookingPayment>  $query
     * @param  list<int>  $ids
     */
    private function assertNotAwaitingPlatform(Agency $agency, Builder $query, array $ids, string $field): void
    {
        if ($ids === []) {
            return;
        }

        $table = $query->getModel()->getTable();
        $eligible = $this->calculator->exceptAwaitingPlatform($query->whereIn("{$table}.id", $ids), $agency)
            ->pluck("{$table}.id")->map(fn ($id) => (int) $id)->all();
        foreach ($ids as $id) {
            if (! in_array($id, $eligible, true)) {
                $this->ineligibleItem($field, $id);
            }
        }
    }

    /** @param  list<int>  $bookingIds */
    private function assertNotHeldForRefund(array $bookingIds): void
    {
        foreach ($this->calculator->heldForRefundAmong($bookingIds) as $id) {
            $this->ineligibleItem('booking_payment_ids', $id);
        }
    }

    private function ineligibleItem(string $field, int $id): never
    {
        throw ValidationException::withMessages([$field => __('money_out.payout.ineligible_item', ['id' => $id])]);
    }

    /** Une destination citée à la préparation appartient au bénéficiaire (vérifiée ou non). */
    /**
     * VERIF-594 N-1 — sans destination citée, un reversement prend la destination par défaut du
     * bénéficiaire, si elle est vérifiée POUR CETTE AGENCE. Sinon il n'en a pas : l'approbateur
     * pourra la fixer.
     */
    private function defaultVerifiedDestination(int $beneficiaryId, int $agencyId): ?PayoutMethod
    {
        return PayoutMethod::query()
            ->where('user_id', $beneficiaryId)
            ->where('is_default', true)
            ->verifiedFor($agencyId)
            ->first();
    }

    /** VERIF-594 N-1 — la destination citée par l'approbateur : du bénéficiaire, vérifiée pour l'agence. */
    private function approvableDestination(Payout $payout, int $payoutMethodId): PayoutMethod
    {
        $destination = $payout->payee_role === PayeeRole::Tenant ? null : PayoutMethod::query()
            ->whereKey($payoutMethodId)
            ->where('user_id', $payout->beneficiaryUserId())
            ->verifiedFor((int) $payout->agency_id)
            ->first();

        abort_code_if($destination === null, 422, 'payout.unverified_destination');

        return $destination;
    }

    private function destinationOf(mixed $payoutMethodId, int $beneficiaryId): ?PayoutMethod
    {
        if ($payoutMethodId === null || $payoutMethodId === '') {
            return null;
        }

        $method = PayoutMethod::query()->whereKey((int) $payoutMethodId)->where('user_id', $beneficiaryId)->first();
        if ($method === null) {
            throw ValidationException::withMessages(['payout_method_id' => __('money_out.payout.foreign_destination')]);
        }

        return $method;
    }

    private function paymentMethodOf(mixed $requested, Payout $payout): ?PaymentMethod
    {
        if ($requested instanceof PaymentMethod) {
            return $requested;
        }
        if (is_string($requested) && $requested !== '') {
            return PaymentMethod::tryFrom($requested);
        }

        return $payout->payment_method;
    }

    /**
     * ADR-0039 §6 — le mobile money et le virement ne partent que vers une destination du
     * bénéficiaire VÉRIFIÉE PAR L'AGENCE DU REVERSEMENT (VERIF-594 M-6), de la nature du moyen choisi. Le locataire d'une caution rendue n'a pas
     * toujours de compte : sa destination reste hors de ce contrôle (Notes du ticket).
     */
    private function verifiedDestination(Payout $payout, PaymentMethod $method, mixed $requestedId): ?PayoutMethod
    {
        $kinds = self::DESTINATION_KINDS[$method->value] ?? null;
        if ($kinds === null || $payout->payee_role === PayeeRole::Tenant) {
            return null;
        }

        $id = ($requestedId !== null && $requestedId !== '') ? (int) $requestedId : $payout->payout_method_id;
        $destination = $id === null ? null : PayoutMethod::query()
            ->whereKey($id)
            ->where('user_id', $payout->beneficiaryUserId())
            ->verifiedFor((int) $payout->agency_id)
            ->first();

        abort_code_if(
            $destination === null || ! in_array($destination->kind, $kinds, true),
            422,
            'payout.unverified_destination',
        );

        return $destination;
    }

    /**
     * VERIF-594 M-4 — l'approbation couvre la destination. Un reversement approuvé ne part que vers
     * la destination approuvée, dont le numéro n'a pas changé depuis (même `id`, même empreinte) ;
     * approuvé sans destination, il ne part vers aucune (espèces, chèque). Un reversement que
     * personne n'a approuvé n'a rien à comparer.
     */
    private function assertApprovedDestination(Payout $payout, ?PayoutMethod $destination): void
    {
        if ($payout->approved_by_id === null || $destination === null) {
            return;
        }

        $metadata = $payout->metadata ?? [];
        $approvedId = $metadata['approved_payout_method_id'] ?? null;
        $approvedFingerprint = $metadata['approved_destination_fingerprint'] ?? null;

        abort_code_if(
            $approvedId === null
                || (int) $approvedId !== (int) $destination->id
                || ! is_string($approvedFingerprint)
                // TCK-2430 — sous toutes les clés reconnues : une rotation d'`APP_KEY` ne bloque pas ce qui a été approuvé.
                || array_filter($destination->fingerprints(), fn (string $fingerprint): bool => hash_equals($approvedFingerprint, $fingerprint)) === [],
            422,
            'payout.destination_changed_since_approval',
        );
    }

    /**
     * VERIF-594 M-4 — celui qui a vérifié une destination pour l'agence ne la paie pas dans les 24 h
     * qui suivent, approbation ou non : sinon un seul membre vérifie le numéro qu'il veut et paie
     * aussitôt. Passé ce délai, l'avis au titulaire (ADR-0039 §6) a eu le temps d'agir.
     */
    private function assertNotFreshlyVerifiedBy(Payout $payout, ?PayoutMethod $destination, User $actor): void
    {
        abort_code_if($this->freshlyVerifiedBy($payout, $destination, $actor), 403, 'payout.verifier_cannot_pay_yet');
    }

    /** `$actor` a-t-il vérifié `$destination` pour l'agence du reversement il y a moins de 24 h ? */
    private function freshlyVerifiedBy(Payout $payout, ?PayoutMethod $destination, User $actor): bool
    {
        $verification = $destination?->verificationFor((int) $payout->agency_id);

        return $verification !== null
            && (int) $verification->verified_by_id === (int) $actor->id
            && $verification->verified_at !== null
            && $verification->verified_at->gt(now()->subHours(self::VERIFIER_PAY_DELAY_HOURS));
    }

    /**
     * L'état de naissance d'une sortie d'argent : `awaiting_approval` quand {@see PayoutApprovalRule}
     * l'exige, sinon `scheduled` ou `pending`. `$agency` est la ligne relue sous verrou.
     */
    public function initialStatus(Agency $agency, float $net, Currency|string|null $currency, mixed $scheduledAt, PayeeRole $role, ?int $beneficiaryKey): PayoutStatus
    {
        if ($this->approvalRule->requiresApproval($agency, $net, $currency, $role, $beneficiaryKey)) {
            return PayoutStatus::AwaitingApproval;
        }

        return $scheduledAt !== null && $scheduledAt !== '' ? PayoutStatus::Scheduled : PayoutStatus::Pending;
    }

    /** La ligne agence relue sous verrou : le point de sérialisation des sorties d'une agence. */
    private function lockAgency(Agency $agency): Agency
    {
        /** @var Agency */
        return Agency::query()->whereKey($agency->id)->lockForUpdate()->firstOrFail();
    }

    /**
     * Les pièces d'un reversement annulé ou échoué redeviennent reversables (ADR-0039 §3).
     */
    /**
     * VERIF-594 passe 2, N-2 — une caution dont le reversement est refusé (`cancel`, le seul refus de
     * l'approbateur) ou échoue n'a rien rendu : son montant quitte `deposit_refunded_amount`, sous le
     * verrou du bail (pris après celui du reversement), et elle se rend de nouveau. Sans cela, le bail
     * restait « caution rendue » sans qu'aucun argent soit parti (`deposit_refund.already_refunded`).
     *
     * Une seule fois par reversement : seulement depuis un état qui tenait la caution — un reversement
     * `failed` puis annulé ne la rend pas deux fois. La ligne `deposit_refund` du bail (le journal de
     * TCK-027) passe `failed`, et l'activité `deposit_refund_reversed` trace le retour.
     */
    private function releaseDeposit(Payout $payout, PayoutStatus $previous, string $outcome, ?User $actor): void
    {
        // TCK-2052 — un constaté (remboursement déjà sorti) n'est pas une caution.
        if ($payout->payee_role !== PayeeRole::Tenant || $payout->lease_id === null || $payout->isObservedRefund()
            || ! in_array($previous, PayoutStatus::holdingItems(), true)) {
            return;
        }

        /** @var Lease|null $lease */
        $lease = Lease::query()->whereKey($payout->lease_id)->lockForUpdate()->first();
        if ($lease === null) {
            return;
        }

        $amount = (float) $payout->net_amount;
        $refunded = max(0.0, round((float) ($lease->deposit_refunded_amount ?? 0) - $amount, 2));
        $lease->forceFill([
            'deposit_refunded_amount' => $refunded,
            'deposit_refunded_at' => $refunded > 0 ? $lease->deposit_refunded_at : null,
        ])->save();

        $line = $this->depositRefundLine($payout);
        $line?->update(['status' => PaymentStatus::Failed]);
        $invoice = $this->releaseRetentionInvoice($payout, $actor);

        activity('Lease')
            ->performedOn($lease)
            ->causedBy($actor)
            ->withProperties([
                'payout_id' => $payout->id, 'amount' => $amount, 'outcome' => $outcome, 'lease_payment_id' => $line?->id,
                'invoice_id' => $invoice?->id, 'invoice_status' => $invoice?->status->value,
            ])
            ->event('deposit_refund_reversed')
            ->log('deposit_refund_reversed');

        // P355.03 — l'avis « restitution enregistrée » ne vaut plus : les deux parties l'apprennent.
        DB::afterCommit(fn () => rescue(function () use ($lease, $payout): void {
            $lease->loadMissing(['tenant.user', 'landlord', 'property']);
            foreach (collect([$lease->tenant?->user, $lease->landlord])->filter()->unique('id') as $partie) {
                app(NotificationService::class)->send($partie, NotificationCode::LeaseDepositRefundReversed, [
                    'amount' => NotificationRenderer::money($payout->net_amount, $payout->currency),
                    'reference' => $lease->reference_number ?? '#'.$lease->id,
                    'property' => $lease->property?->title,
                ], NotificationTarget::of('lease', $lease->id));
            }
        }));
    }

    /**
     * VERIF-594 passe 3, P3-2 — la ligne `deposit_refund` d'une caution rendue se retrouve par le lien
     * que la restitution a posé (`metadata.lease_payment_id`), jamais par son montant : deux
     * restitutions de même montant se départageaient par l'id le plus récent, et l'annulation de la
     * première faisait échouer la ligne de la seconde. Seule une ligne encore `pending` bouge.
     */
    private function depositRefundLine(Payout $payout): ?LeasePayment
    {
        $lineId = $payout->metadata['lease_payment_id'] ?? null;
        if ($payout->payee_role !== PayeeRole::Tenant || $payout->lease_id === null || $lineId === null || $payout->isObservedRefund()) {
            return null;
        }

        return LeasePayment::query()
            ->whereKey((int) $lineId)
            ->where('lease_id', $payout->lease_id)
            ->where('payment_type', LeasePaymentType::DepositRefund->value)
            ->where('status', PaymentStatus::Pending->value)
            ->first();
    }

    /**
     * VERIF-594 passe 3, P3-1 — la facture de retenue d'une restitution refusée ou échouée tombe avec
     * elle : sinon la restitution suivante en créait une seconde, et la retenue se facturait deux fois
     * au locataire. Elle suit le chemin d'annulation de toute facture ({@see InvoiceService::cancel}) :
     * un brouillon s'annule, une facture émise se contrepasse par un avoir. Une facture déjà payée ou
     * annulée reste telle quelle — la restitution n'a pas à défaire un règlement.
     *
     * Passe 4, P4-4 — la facture se relit sous verrou (après le reversement et le bail, l'ordre de
     * toute sortie) et son statut se juge sur cette ligne : lue sans verrou, une facture réglée entre
     * la lecture et l'annulation faisait échouer tout le refus sur `invoice.cannot_cancel`. Réglée
     * avant, elle reste payée, et le restituable la déduit (P4-1).
     */
    private function releaseRetentionInvoice(Payout $payout, ?User $actor): ?Invoice
    {
        $invoiceId = $payout->metadata['invoice_id'] ?? null;
        $invoice = $invoiceId === null ? null : Invoice::query()->whereKey((int) $invoiceId)->lockForUpdate()->first();
        if ($invoice === null) {
            return null;
        }

        if (in_array($invoice->status, [InvoiceStatus::Draft, InvoiceStatus::Sent, InvoiceStatus::Overdue], true)) {
            return app(InvoiceService::class)->cancel($invoice, $actor);
        }

        return $invoice;
    }

    private function detachItems(Payout $payout): void
    {
        DB::table('payout_lease_payment')->where('payout_id', $payout->id)->delete();
        DB::table('payout_booking_payment')->where('payout_id', $payout->id)->delete();
        ServiceProviderBill::query()->where('imputed_payout_id', $payout->id)->update(['imputed_payout_id' => null]);
        // TCK-2151 (point 2.7) — ses reprises reviennent, comme ses pièces.
        $this->clawbacks->release($payout);
        $this->credits->release($payout);
        // P206.01 — la pénalité redevient reversable, sa copie s'efface avec le rattachement.
        DB::table('lease_payments')->where('late_fee_payout_id', $payout->id)->update([
            'late_fee_payout_id' => null,
            'late_fee_payout_amount' => null,
            'late_fee_payout_commission_rate' => null,
            'late_fee_payout_commission_amount' => null,
        ]);
        DB::table('invoices')->where('landlord_payout_id', $payout->id)->update([
            'landlord_payout_id' => null,
            'landlord_payout_amount' => null,
            'landlord_payout_commission_rate' => null,
            'landlord_payout_commission_amount' => null,
        ]);
    }

    /** Les approbateurs possibles d'un reversement en attente, hors émetteur et bénéficiaire. */
    public function notifyApprovers(Payout $payout, Agency $agency): void
    {
        if ($payout->status !== PayoutStatus::AwaitingApproval) {
            return;
        }

        foreach ($this->approvers->othersFor($payout, $agency) as $recipient) {
            $this->notifications()->send($recipient, NotificationCode::PayoutAwaitingApproval, self::notificationParams($payout), NotificationTarget::of('payout_approvals')->forAgency($agency->id));
        }
    }

    /** @param  array<string, mixed>  $extra */
    private function notifyBeneficiary(Payout $payout, NotificationCode $code, array $extra): void
    {
        $beneficiaryId = $payout->beneficiaryUserId();
        $beneficiary = $beneficiaryId !== null ? User::query()->find($beneficiaryId) : null;
        if ($beneficiary !== null) {
            $this->notifications()->send($beneficiary, $code, self::notificationParams($payout) + $extra);
        }
    }

    /**
     * Les paramètres communs des avis d'un reversement : sa référence et son NET, montant brut que
     * le rendu formate dans la langue du destinataire (ADR-0032).
     *
     * @return array{reference: ?string, amount: array{amount: string, currency: string}}
     */
    public static function notificationParams(Payout $payout): array
    {
        return [
            'reference' => $payout->reference_number,
            'amount' => NotificationRenderer::money($payout->net_amount, $payout->currency),
        ];
    }

    private function notifications(): NotificationService
    {
        return app(NotificationService::class);
    }

    /**
     * @return list<int>
     */
    private function ids(mixed $values): array
    {
        return Collection::wrap($values)
            ->filter(fn ($v) => $v !== null && $v !== '')
            ->map(fn ($v) => (int) $v)
            ->unique()
            ->values()
            ->all();
    }

    private function dateOf(mixed $value): ?string
    {
        return $value === null ? null : Carbon::parse($value)->toDateString();
    }
}
