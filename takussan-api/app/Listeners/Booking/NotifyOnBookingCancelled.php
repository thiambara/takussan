<?php

namespace App\Listeners\Booking;

use App\Domain\Notifications\NotificationCode;
use App\Events\Booking\BookingClosed;
use App\Models\Enums\CancellationBy;
use App\Services\Booking\AvisAuClientSansCompte;
use App\Services\Booking\BookingNotificationParams;
use App\Services\Booking\BookingStakeholders;
use App\Services\Model\NotificationService;

/**
 * TCK-596 — une annulation prévient toutes les parties prenantes, moins son auteur : le client
 * qui annule prévient le bailleur et l'agent du bien, l'agent qui annule prévient le client et le
 * bailleur.
 *
 * Seulement pour `cancelled` : le refus prévient déjà le client (`BookingService::reject`), et
 * l'expiration passe par `BookingExpiredNotification`.
 */
class NotifyOnBookingCancelled
{
    public function __construct(
        private readonly BookingStakeholders $stakeholders,
        private readonly NotificationService $notifications,
        private readonly AvisAuClientSansCompte $sansCompte,
    ) {}

    public function handle(BookingClosed $event): void
    {
        if ($event->reason !== BookingClosed::REASON_CANCELLED) {
            return;
        }

        $booking = $event->booking;
        $code = NotificationCode::BookingCancelled;

        // P374.01 (TCK-4074) — le client, le bailleur ou l'agence : l'avis dit qui a annulé.
        $auteur = array_filter([NotificationCode::AUTEUR => match ($booking->cancellation_by) {
            CancellationBy::Customer => 'client',
            CancellationBy::Owner => 'landlord',
            CancellationBy::Agent => 'agency',
            default => null,
        }]);

        foreach ($this->stakeholders->for($booking) as $user) {
            if ($user->id === $event->authorId) {
                continue;
            }
            // TCK-4026 — le motif partagé, au client seul ; l'avis aux autres parties ne change pas.
            $motif = $booking->motifDAnnulationPartage() && $user->id === $booking->customer?->user_id ? ['reason' => $booking->cancellation_reason] : [];
            $this->notifications->send($user, $code, BookingNotificationParams::for($booking, $code) + $motif + $auteur, BookingNotificationParams::target($booking));
        }

        // TCK-3619 — le client sans compte n'est pas une partie prenante à notifier : le téléphone de sa fiche.
        $this->sansCompte->envoyer($booking, $code);
    }
}
