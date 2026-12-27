<?php

namespace App\Services\Model;

use App\Domain\Notifications\NotificationCode;
use App\Events\Payments\BookingPaymentRefunded;
use App\Jobs\Accounting\RematchAfterManualSettlementJob;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\Currency;
use App\Models\Enums\PaymentStatus;
use App\Models\User;
use App\Services\Billing\PlatformPayoutService;
use App\Services\Booking\BookingRefundTaskService;
use App\Services\Payments\PaymentGatewayService;
use App\Services\Payout\AvisDEncaissementDuBailleur;
use App\Services\Payout\EncaissementDuBailleur;
use App\Services\Payout\ObservedRefundPayout;
use App\Services\Payout\PayoutClawbacks;
use Illuminate\Support\Facades\DB;

class BookingPaymentService
{
    public function __construct(
        private readonly BookingRefundTaskService $refundTasks,
        private readonly PlatformPayoutService $platformPayouts,
        private readonly ObservedRefundPayout $observedRefunds,
        private readonly PayoutClawbacks $clawbacks,
        private readonly EncaissementDuBailleur $duBailleur,
        private readonly AvisDEncaissementDuBailleur $avisALAgence,
    ) {}

    /**
     * TCK-1916 (P170.02, décision du porteur) — `$boundedByRemaining` : le montant saisi par le
     * personnel ne dépasse pas le reste dû ({@see remainingReversable()}), jugé sous le verrou de la
     * réservation pour que deux saisies concurrentes ne passent pas toutes deux la borne. Le client
     * n'en a pas besoin : son montant est dérivé ({@see dueFromCustomer()}).
     *
     * @param  array<string,mixed>  $data
     */
    public function create(Booking $booking, User $user, array $data, bool $boundedByRemaining = false): BookingPayment
    {
        if (! $boundedByRemaining) {
            return $this->write($booking, $user, $data);
        }

        return DB::transaction(function () use ($booking, $user, $data): BookingPayment {
            Booking::query()->whereKey($booking->getKey())->lockForUpdate()->firstOrFail();
            // Des paiements lus avant le verrou ne disent plus le reste dû.
            $booking->unsetRelation('payments');

            $type = $data['payment_type'] instanceof BookingPaymentType
                ? $data['payment_type']
                : BookingPaymentType::from((string) $data['payment_type']);

            // TCK-2892 — seuls l'acompte et le solde règlent le total : les frais, la caution et un
            // paiement « autre » n'en sont pas bornés (ils ne bornaient que `fee` jusqu'ici).
            if (in_array($type, BookingPaymentType::reglantLeTotal(), true)) {
                $remaining = $this->remainingReversable($booking);
                abort_code_if(
                    (float) $data['amount'] > $remaining,
                    422,
                    'booking_payment.exceeds_remaining',
                    ['remaining' => $remaining],
                );
            }

            $this->ecarterLesPaiementsEnLigne($booking, $user, $data);

            return $this->write($booking, $user, $data);
        });
    }

    /**
     * ADR-0160, point 2 — la demande de paiement du client : le montant et la nature sont dérivés ({@see dueFromCustomer()}), et
     * la ligne encore ouverte de même nature est reprise au lieu d'en créer une seconde, sous le verrou de la réservation.
     *
     * @param  array<string,mixed>  $data
     */
    public function demanderParLeClient(Booking $booking, User $user, array $data): BookingPayment
    {
        return DB::transaction(function () use ($booking, $user, $data): BookingPayment {
            $booking = Booking::query()->whereKey($booking->getKey())->lockForUpdate()->firstOrFail();
            [$amount, $type] = $this->dueFromCustomer($booking);

            $ouverte = $booking->payments()
                ->whereIn('status', [PaymentStatus::Pending->value, PaymentStatus::Failed->value])
                ->where('payment_type', $type)
                ->lockForUpdate()->latest('id')->first();
            if ($ouverte === null) {
                return $this->write($booking, $user, [...$data, 'amount' => $amount, 'payment_type' => $type]);
            }

            // Le dû a pu baisser depuis (un encaissement à la main) : la ligne ne demande jamais plus.
            if ((float) $ouverte->amount > $amount) {
                $ouverte->update(['amount' => $amount]);
            }

            return $ouverte;
        });
    }

    /**
     * ADR-0160, point 4 — un paiement à la main est refusé tant qu'un paiement en ligne est ouvert sur la réservation, sauf
     * passage outre motivé : la même règle qu'un loyer (`LeasePaymentService::markPaid`).
     *
     * @param  array<string,mixed>  $data
     */
    private function ecarterLesPaiementsEnLigne(Booking $booking, User $user, array $data): void
    {
        $gateway = app(PaymentGatewayService::class);
        $lignes = $booking->payments()->whereIn('status', [PaymentStatus::Pending->value, PaymentStatus::Failed->value])
            ->orderBy('id')->lockForUpdate()->get();

        foreach ($lignes as $ligne) {
            if (empty($data['override_open_checkout'])) {
                $gateway->assertNoOpenCheckout($ligne);

                continue;
            }
            $ecarte = $gateway->supersedeOpenCheckout($ligne, (string) ($data['override_reason'] ?? ''));
            if ($ecarte !== null) {
                $ligne->save();
                $gateway->logCheckoutOverride($ligne, $user, $ecarte, 'booking_payment_recorded');
            }
        }
    }

    /**
     * TCK-1916 (P170.02) — ce qui reste à encaisser sur le total de la réservation : `total_amount`
     * moins les lignes `paid` d'acompte et de solde. Les frais (`fee`) ne sont pas dans le total
     * reversable au bailleur (ADR-0039 § 3) : ils n'en sont ni bornés ni déduits.
     */
    public function remainingReversable(Booking $booking): float
    {
        // La fiche lit déjà ses paiements : une aptitude par ligne ne refait pas la somme.
        $paid = $booking->relationLoaded('payments')
            ? (float) $booking->payments->filter(fn (BookingPayment $p): bool => $p->status === PaymentStatus::Paid && in_array($p->payment_type, BookingPaymentType::reglantLeTotal(), true))->sum('amount')
            : (float) $booking->payments()
                ->where('status', PaymentStatus::Paid->value)
                ->whereIn('payment_type', array_map(fn (BookingPaymentType $t): string => $t->value, BookingPaymentType::reglantLeTotal()))
                ->sum('amount');

        return max((float) $booking->total_amount - $paid, 0.0);
    }

    /**
     * @param  array<string,mixed>  $data
     */
    private function write(Booking $booking, User $user, array $data): BookingPayment
    {
        $status = (isset($data['status']) && $data['status'] !== null && $data['status'] !== '')
            ? $data['status']
            : PaymentStatus::Paid->value;
        // Only stamp `paid_at` when the row is actually paid; otherwise leave
        // it null so the payment shows as pending/partial/etc. correctly.
        $isPaid = $status === PaymentStatus::Paid->value
            || ($status instanceof PaymentStatus && $status === PaymentStatus::Paid);

        $payment = $booking->payments()->make([
            'payer_id' => $booking->customer_id,
            'collector_id' => $user->id,
            'reference_number' => ReferenceNumberGenerator::bookingPayment(),
            'receipt_number' => ReferenceNumberGenerator::receipt(),
            'amount' => $data['amount'],
            'currency' => $booking->currency?->value ?? 'XOF',
            'payment_type' => $data['payment_type'],
            'payment_method' => $data['payment_method'] ?? null,
            'status' => $status instanceof PaymentStatus ? $status->value : $status,
            'paid_at' => $isPaid ? ($data['paid_at'] ?? now()) : ($data['paid_at'] ?? null),
            'transaction_id' => $data['transaction_id'] ?? null,
            'notes' => $data['notes'] ?? null,
        ]);
        // P351.01 (ADR-0159, point 1) — saisi par le bailleur, c'est lui qui a reçu la somme.
        $payment->received_by_landlord = $isPaid && EncaissementDuBailleur::concerne($payment->payment_type) && EncaissementDuBailleur::recuPar($user, $booking);
        $payment->save();
        if ($payment->received_by_landlord) {
            $this->duBailleur->retenirLaCommission($payment);
            // P351.04 (ADR-0159, point 6)
            DB::afterCommit(fn () => $this->avisALAgence->surLaReservation($payment, NotificationCode::BookingPaymentReceivedByLandlord, (float) $payment->amount, $user->id));
        }

        // TCK-3463 (P281.07) — un relevé déjà importé porte peut-être sa ligne.
        if ($isPaid) {
            RematchAfterManualSettlementJob::pour($payment);
        }

        return $payment;
    }

    /**
     * TCK-1309 (P133.05, décision du porteur) — ce que le client doit payer maintenant, dérivé par
     * l'API : l'acompte tant qu'aucun paiement n'est acquitté (s'il y en a un), sinon le reste dû
     * (total moins les lignes `paid`). Le navigateur faisait ce calcul et l'API écrivait son
     * résultat tel quel. Même règle que celle du navigateur, déplacée : les lignes
     * `partially_paid` et `refunded` ne comptent pas.
     *
     * Le refus de l'écriture (`booking_payment.nothing_due`) enveloppe {@see self::aRegler()}.
     *
     * @return array{0: float, 1: string} le montant et le `payment_type`
     */
    public function dueFromCustomer(Booking $booking): array
    {
        $du = $this->aRegler($booking);
        abort_code_if($du === null, 422, 'booking_payment.nothing_due');

        return $du;
    }

    /**
     * TCK-3007 — la même règle, en lecture : `null` quand plus rien n'est dû. `abilities.pay`
     * (`GestesDeLaReservation::peutPayer`) la lit, pour ne pas recompter le dû à côté.
     *
     * @return array{0: float, 1: string}|null le montant et le `payment_type`
     */
    public function aRegler(Booking $booking): ?array
    {
        // TCK-2892 — une caution ou un paiement « autre » encaissé ne réduit pas ce que le client doit
        // sur le séjour.
        $paid = (float) $booking->payments()->where('status', PaymentStatus::Paid->value)
            ->whereNotIn('payment_type', [BookingPaymentType::SecurityDeposit->value, BookingPaymentType::Other->value])
            ->sum('amount');
        $remaining = max((float) $booking->total_amount - $paid, 0.0);
        if ($remaining <= 0) {
            return null;
        }

        $deposit = (float) $booking->deposit_amount;
        if ($paid <= 0 && $deposit > 0) {
            return [$deposit, BookingPaymentType::Deposit->value];
        }

        return [$remaining, BookingPaymentType::Advance->value];
    }

    /**
     * TCK-596 — la ligne du paiement est verrouillée puis relue : deux remboursements concurrents
     * du même acompte ne passent pas tous deux le contrôle `paid`. Le dernier paiement remboursé,
     * même en partie (TCK-1214), clôt la tâche « remboursement à traiter ».
     *
     * @param  array<string,mixed>  $data
     */
    public function refund(BookingPayment $payment, array $data, ?User $by = null): BookingPayment
    {
        // P351.03 (ADR-0159, point 5) — le bailleur dit qui a rendu l'argent ; tout autre le rend pour l'agence.
        $parLeBailleur = ($data['returned_by'] ?? null) === 'landlord';
        $payment = DB::transaction(function () use ($payment, $data, $by, $parLeBailleur): BookingPayment {
            $payment = BookingPayment::query()->whereKey($payment->getKey())->lockForUpdate()->firstOrFail();

            abort_code_unless(
                $payment->status === PaymentStatus::Paid,
                422,
                'booking_payment.refund_unpaid'
            );

            // TCK-1160 (P76.04) — un acompte soldé par une intégration de la PLATEFORME est chez
            // elle, et elle le reverse à l'agence à la clôture : son remboursement passe par le
            // fournisseur (webhook), jamais par une déclaration de l'agence.
            abort_code_if(
                $this->platformPayouts->isSettledByPlatform($payment),
                422,
                'booking_payment.refund_settled_by_platform'
            );

            // TCK-1214 (P76.02) — un remboursement partiel laisse l'acompte `paid` : le suivant
            // s'ajoute au premier, dans la limite du montant.
            $alreadyRefunded = (float) ($payment->refund_amount ?? 0);
            abort_code_if(
                $alreadyRefunded + (float) $data['refund_amount'] > (float) $payment->amount,
                422,
                'booking_payment.refund_exceeds_paid'
            );

            // TCK-596 — une devise sans sous-unité (XOF) ne rembourse pas 1 000,50.
            $currency = $payment->currency instanceof Currency ? $payment->currency : Currency::XOF;
            abort_code_if(
                $currency->decimalPlaces() === 0 && preg_match('/^\d+(\.0+)?$/', (string) $data['refund_amount']) !== 1,
                422,
                'booking_payment.refund_fractional'
            );

            // TCK-1214 (P76.02, option (b)) — seul un remboursement total passe l'acompte à
            // `refunded` ; un partiel le laisse `paid`, compté à `montant − refund_amount`.
            $refunded = $alreadyRefunded + (float) $data['refund_amount'];
            $payment->update([
                'status' => ($refunded >= (float) $payment->amount ? PaymentStatus::Refunded : PaymentStatus::Paid)->value,
                'refund_amount' => $refunded,
                'refund_reason' => $data['refund_reason'] ?? $payment->refund_reason,
            ]);

            if ($parLeBailleur || $payment->received_by_landlord) {
                $this->duBailleur->acompteRendu($payment, (float) $data['refund_amount'], $parLeBailleur);
            }

            // TCK-2052 (ADR-0039, amendement du 2026-10-23) — l'argent est sorti du compte de
            // l'agence : un `Payout` constaté, de CE remboursement, que le débit du relevé rapproche.
            // P351.03 — sauf rendu par le bailleur : rien n'est sorti, et rien n'est à lui reprendre.
            if (! $parLeBailleur) {
                $this->observedRefunds->record($payment, (float) $data['refund_amount'], now(), auth()->id() !== null ? (int) auth()->id() : null);
            }

            // TCK-2151 (ADR-0039, amendement du 2026-10-24, point 2) — l'acompte déjà reversé au
            // bailleur : une reprise au net de commission, imputée à son reversement suivant.
            if (! $parLeBailleur) {
                $this->clawbacks->recordRefund($payment, (float) $data['refund_amount'], now());
            }

            // TCK-3744 (P320.03) — le client et le bailleur sont avertis de CETTE somme.
            event(new BookingPaymentRefunded((int) $payment->getKey(), (float) $data['refund_amount'], $by?->id, $parLeBailleur));

            return $payment->refresh();
        });

        $payment->loadMissing('booking');
        if ($payment->booking !== null) {
            $this->refundTasks->closeIfSettled($payment->booking);
        }

        return $payment;
    }
}
