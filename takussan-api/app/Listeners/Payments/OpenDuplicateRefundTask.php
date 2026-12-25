<?php

namespace App\Listeners\Payments;

use App\Events\Payments\DuplicatePaymentReceived;
use App\Models\BookingPayment;
use App\Services\Booking\BookingRefundTaskService;
use App\Services\Invoice\InvoiceRefundTaskService;

/** TCK-3742 (P320.02) — l'encaissement à rembourser ouvre sa tâche ; rouverte si elle était close. */
class OpenDuplicateRefundTask
{
    public function __construct(
        private readonly BookingRefundTaskService $bookings,
        private readonly InvoiceRefundTaskService $invoices,
    ) {}

    public function handle(DuplicatePaymentReceived $event): void
    {
        if (! $event->payable instanceof BookingPayment) {
            $this->invoices->openFor($event->payable->refresh());

            return;
        }

        $booking = $event->payable->booking()->first();
        if ($booking !== null && $booking->closeSansAvoirEuLieu()) {
            $this->bookings->openForDuplicate($booking);
        }
    }
}
