<?php

namespace App\Services\Payments;

use App\Models\BookingPayment;
use App\Models\Invoice;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Booking\BookingRefundTaskService;
use App\Services\Invoice\InvoiceRefundTaskService;
use App\Services\Lease\LeaseDuplicateRefundTaskService;
use App\Services\Payout\ObservedRefundPayout;
use Illuminate\Support\Facades\DB;

/**
 * « Doublon remboursé » d'une échéance (TCK-608), d'un paiement de réservation ou d'une facture (TCK-3742) : pose `refunded_at` sur
 * chaque doublon non remboursé, sous le verrou de la ligne, journalise, et clôt la tâche. Le geste CONSTATE un remboursement fait
 * hors de l'application : aucune somme n'est envoyée, aucun statut ne change.
 *
 * ADR-0159, point 7 — chacun constate ce qu'il a encaissé : l'agence n'éteint pas un doublon de la plateforme (422), ni l'inverse.
 * Point 11 — ce que l'agence a rendu écrit un `Payout` constaté, que le débit de son relevé retrouve.
 */
final class ConstatDuDoublonRembourse
{
    /** Le domaine des codes de refus de chaque pièce. */
    private const DOMAINES = [LeasePayment::class => 'lease_payment', BookingPayment::class => 'booking_payment', Invoice::class => 'invoice'];

    /**
     * @template T of LeasePayment|BookingPayment|Invoice
     *
     * @param  T  $payable
     * @return T
     */
    public static function inscrire(LeasePayment|BookingPayment|Invoice $payable, ?User $auteur, ?string $note, bool $parLaPlateforme = false): LeasePayment|BookingPayment|Invoice
    {
        $domaine = self::DOMAINES[$payable::class];

        $ligne = DB::transaction(function () use ($payable, $auteur, $note, $parLaPlateforme, $domaine): LeasePayment|BookingPayment|Invoice {
            $ligne = $payable->newQuery()->whereKey($payable->getKey())->lockForUpdate()->firstOrFail();
            $avant = is_array($ligne->metadata) ? $ligne->metadata : [];

            [$metadata, $marques] = DuplicatePayments::markAllRefunded($avant, now(), $parLaPlateforme);
            if ($marques === 0) {
                abort_code_if(! $parLaPlateforme && DuplicatePayments::resteALaPlateformeSeule($avant), 422, "{$domaine}.duplicate_refund_by_platform");
                abort_code(409, "{$domaine}.no_duplicate_to_refund");
            }

            $ligne->forceFill(['metadata' => $metadata])->save();
            if (! $parLaPlateforme) {
                app(ObservedRefundPayout::class)->recordDuplicate($ligne, DuplicatePayments::totalRendu($metadata, false) - DuplicatePayments::totalRendu($avant, false), now(), $auteur?->id);
            }

            activity(class_basename($ligne))
                ->causedBy($auteur)
                ->performedOn($ligne)
                ->withProperties(['marked' => $marques, 'note' => $note])
                ->event('duplicate_refunded')
                ->log('duplicate_refunded');

            return $ligne->refresh();
        });

        self::cloreLaTache($ligne);

        return $ligne;
    }

    /** Hors de la transaction : la tâche d'une réservation se prend sous le verrou de celle-ci, qui passe avant ses paiements. */
    private static function cloreLaTache(LeasePayment|BookingPayment|Invoice $ligne): void
    {
        match (true) {
            $ligne instanceof LeasePayment => app(LeaseDuplicateRefundTaskService::class)->closeIfSettled($ligne),
            $ligne instanceof Invoice => app(InvoiceRefundTaskService::class)->closeIfSettled($ligne),
            $ligne->booking !== null => app(BookingRefundTaskService::class)->closeIfSettled($ligne->booking),
            default => null,
        };
    }
}
