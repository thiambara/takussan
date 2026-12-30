<?php

namespace App\Services\Payout;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\BookingPayment;
use App\Models\Lease;
use App\Services\Booking\BookingNotificationParams;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payments\SuiveursDuPaiement;

/**
 * P351.04 (TCK-4051 ; ADR-0159, point 6) — l'agence apprend que le bailleur a reçu, ou rendu, une somme lui-même : par la
 * cloche et l'e-mail, jamais par SMS. À appeler après le COMMIT, et jamais quand le personnel encaisse (P320.01).
 */
final class AvisDEncaissementDuBailleur
{
    public function __construct(
        private readonly NotificationService $notifications,
        private readonly SuiveursDuPaiement $suiveurs,
    ) {}

    /** Loyer, charges, caution ou pénalité : l'agent du bail, à défaut les administrateurs actifs. */
    public function surLeBail(Lease $lease, float $montant, ?int $auteurId): void
    {
        $lease->loadMissing(['agent', 'property']);
        foreach (AdminsDeLAgence::membreSinonDestinataires($lease->agent, $lease->agency_id) as $membre) {
            if ($membre->id !== $auteurId) {
                $this->notifications->send($membre, NotificationCode::LeasePaymentReceivedByLandlord, [
                    'amount' => NotificationRenderer::money($montant, $lease->currency),
                    'property' => $lease->property?->title,
                ], NotificationTarget::of('lease', $lease->id));
            }
        }
    }

    /** Un paiement de réservation : ceux qui en suivent l'argent, hors le client et l'auteur du geste. */
    public function surLaReservation(BookingPayment $payment, NotificationCode $code, float $montant, ?int $auteurId): void
    {
        $booking = $payment->loadMissing('booking.property')->booking;
        if ($booking === null) {
            return;
        }
        foreach ($this->suiveurs->deLaReservation($booking) as $suiveur) {
            if ($suiveur->id !== $auteurId) {
                $this->notifications->send($suiveur, $code, [
                    'amount' => NotificationRenderer::money($montant, $payment->currency),
                ] + BookingNotificationParams::for($booking, $code), BookingNotificationParams::target($booking));
            }
        }
    }
}
