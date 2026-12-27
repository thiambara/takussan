<?php

namespace App\Listeners\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Events\Payments\BookingPaymentRefunded;
use App\Models\BookingPayment;
use App\Services\Booking\BookingNotificationParams;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payout\AvisDEncaissementDuBailleur;
use App\Services\Property\PrimaryPropertyContact;

/**
 * TCK-3744 (P320.03) — le client et le bailleur du bien, par la cloche et l'e-mail. Le créateur d'un
 * bien d'agence qui n'en est pas le bailleur n'est pas prévenu à ce titre.
 */
class NotifyPartiesOfBookingRefund
{
    public function __construct(
        private readonly NotificationService $notifications,
        private readonly AvisDEncaissementDuBailleur $avisALAgence,
    ) {}

    public function handle(BookingPaymentRefunded $event): void
    {
        $payment = BookingPayment::query()->with(['booking.property.owner', 'booking.customer.user'])->find($event->bookingPaymentId);
        $booking = $payment?->booking;
        if ($booking === null) {
            return;
        }

        $target = BookingNotificationParams::target($booking);
        $params = ['amount' => NotificationRenderer::money($event->refundedPart, $payment->currency)]
            + BookingNotificationParams::for($booking, NotificationCode::BookingPaymentRefunded);

        $customer = $booking->customer;
        if ($customer?->user !== null) {
            $this->notifications->send($customer->user, NotificationCode::BookingPaymentRefunded, $params, $target);
        }

        // P351.03 (ADR-0159, point 5) — rendue par le bailleur : l'agence apprend qu'elle n'a rien à rendre.
        if ($event->returnedByLandlord ?? false) {
            $this->avisALAgence->surLaReservation($payment, NotificationCode::BookingPaymentReturnedByLandlord, $event->refundedPart, $event->authorId);
        }

        // P351.09 (ADR-0158, amendement du 2026-12-26) — jamais l'avis de son propre geste ; sans auteur, c'est le fournisseur.
        $landlord = $booking->property?->owner;
        if ($landlord !== null && $landlord->id !== ($event->authorId ?? null) && $landlord->id !== $customer?->user_id && PrimaryPropertyContact::estProprietaire($landlord, $booking->property)) {
            $this->notifications->send($landlord, NotificationCode::BookingPaymentRefundedLandlord, $params + [
                'customer' => trim(($customer?->first_name ?? '').' '.($customer?->last_name ?? '')),
            ], $target);
        }
    }
}
