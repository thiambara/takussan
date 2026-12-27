<?php

namespace App\Services\Booking;

use App\Models\BankStatementLine;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\Capability;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\User;
use App\Services\Payments\EncaissementSaisi;
use App\Services\Payout\EncaissementDuBailleur;
use App\Services\Payout\PayoutClawbacks;
use Illuminate\Support\Facades\DB;

/**
 * P349.06 (TCK-4029 ; ADR-0158, points 1 à 5) — « Saisi par erreur » : un acompte entré à la main n'est jamais entré. La
 * ligne reste, annulée, et ne compte plus ; l'état de la réservation ne change pas. Aucun avis rectificatif : enregistrer
 * un acompte à la main n'en envoie aucun, seul le règlement en ligne avertit.
 */
class AnnulationDUnAcompte
{
    /** Le jour de la saisie se compte à l'heure de l'agence, le Sénégal. */
    public const FUSEAU = 'Africa/Dakar';

    public function __construct(
        private readonly PayoutClawbacks $clawbacks,
        private readonly EncaissementDuBailleur $duBailleur,
        private readonly BookingRefundTaskService $refundTasks,
    ) {}

    /**
     * L'auteur jusqu'à la fin du jour de sa saisie, tant qu'il encaisse sur la réservation ; l'administrateur ensuite. Sans
     * agence, il n'y a pas d'administrateur : c'est le bailleur direct.
     */
    public static function permis(User $lecteur, BookingPayment $acompte): bool
    {
        $booking = $acompte->booking;
        if ($booking === null) {
            return false;
        }

        return BookingMoneyAccess::administre($lecteur, $booking, Capability::PaymentsRefund)
            || ($acompte->created_at?->copy()->timezone(self::FUSEAU)->isSameDay(now(self::FUSEAU)) === true
                && BookingMoneyAccess::canRecordAsCollector($lecteur, $booking)
                && EncaissementSaisi::auteurId($acompte) === (int) $lecteur->id);
    }

    /** Offert même rapproché, ou dans un reversement : le refus dit quoi défaire d'abord. */
    public static function annulable(BookingPayment $acompte): bool
    {
        return $acompte->status === PaymentStatus::Paid && (float) ($acompte->refund_amount ?? 0) <= 0 && EncaissementSaisi::aLaMain($acompte);
    }

    public function annuler(BookingPayment $acompte, User $par, string $motif): BookingPayment
    {
        $annule = DB::transaction(function () use ($acompte, $par, $motif): BookingPayment {
            // La réservation d'abord, comme l'enregistrement d'un paiement : le reste dû se juge sous ce verrou.
            Booking::query()->whereKey($acompte->booking_id)->lockForUpdate()->firstOrFail();
            $locked = BookingPayment::query()->whereKey($acompte->getKey())->lockForUpdate()->firstOrFail();

            abort_code_unless($locked->status === PaymentStatus::Paid, 422, 'booking_payment.annul_not_paid');
            abort_code_if((float) ($locked->refund_amount ?? 0) > 0, 422, 'booking_payment.annul_refunded');
            abort_code_unless(EncaissementSaisi::aLaMain($locked), 422, 'booking_payment.annul_settled_online');
            abort_code_if($locked->bank_reconciled_at !== null, 422, 'booking_payment.annul_reconciled');
            $reversement = EncaissementSaisi::reversementPorteur($locked);
            abort_code_if($reversement !== null && $reversement->status !== PayoutStatus::Completed, 422, 'booking_payment.annul_in_payout', ['reference' => (string) $reversement?->reference_number]);

            $perdu = [
                'amount' => (float) $locked->amount,
                'currency' => $locked->currency?->value,
                'paid_at' => $locked->paid_at?->toIso8601String(),
                'payment_method' => $locked->payment_method?->value,
                'transaction_id' => $locked->transaction_id,
                'recorded_by_id' => EncaissementSaisi::auteurId($locked),
                ...($reversement !== null ? ['payout_id' => $reversement->id] : []),
            ];

            $locked->annulationDEncaissement = true;
            $locked->update(['status' => PaymentStatus::Cancelled]);
            // Déjà versé au bailleur : la ligne reste la pièce de ce reversement, dont le relevé lit la copie ; sa part se reprend.
            $this->clawbacks->recordRefund($locked, (float) $locked->amount, now(), rembourse: false);
            if ($locked->received_by_landlord) {
                $this->duBailleur->ajusterLaCommission($locked, annule: true);
            }
            BankStatementLine::libererLesPropositionsSur($locked);

            activity('BookingPayment')
                ->causedBy($par)
                ->performedOn($locked)
                ->withProperties(['reason' => $motif] + $perdu)
                ->event('booking_payment_annulled')
                ->log('booking_payment_annulled');

            return $locked->refresh();
        });

        // Une réservation fermée n'a plus cet argent à rendre.
        $annule->loadMissing('booking');
        if ($annule->booking !== null) {
            $this->refundTasks->closeIfSettled($annule->booking);
        }

        return $annule;
    }
}
