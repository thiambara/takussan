<?php

namespace App\Listeners\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Events\Payments\BookingPaymentSettledOnline;
use App\Models\BookingPayment;
use App\Services\Booking\BookingNotificationParams;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payments\SuiveursDuPaiement;

/** TCK-3740 (P320.01) — le client et ceux qui suivent la réservation, par la cloche et l'e-mail. */
class NotifyPartiesOfBookingPayment
{
    public function __construct(
        private readonly NotificationService $notifications,
        private readonly SuiveursDuPaiement $suiveurs,
    ) {}

    public function handle(BookingPaymentSettledOnline $event): void
    {
        $payment = BookingPayment::query()->with(['booking.property', 'booking.customer.user'])->find($event->bookingPaymentId);
        $booking = $payment?->booking;
        if ($booking === null) {
            return;
        }

        $target = BookingNotificationParams::target($booking);
        $params = ['amount' => NotificationRenderer::money($payment->amount, $payment->currency)]
            + BookingNotificationParams::for($booking, NotificationCode::BookingPaymentReceived);

        $customer = $booking->customer;
        if ($customer?->user !== null) {
            $this->notifications->send($customer->user, NotificationCode::BookingPaymentReceived, $params, $target);
        }

        $params['customer'] = trim(($customer?->first_name ?? '').' '.($customer?->last_name ?? ''));
        foreach ($this->suiveurs->deLaReservation($booking) as $user) {
            $this->notifications->send($user, NotificationCode::BookingPaymentReceivedStaff, $params, $target);
        }
    }
}
