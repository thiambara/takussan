<?php

namespace App\Listeners\Payments;

use App\Events\Payments\DuplicatePaymentReceived;
use App\Models\BookingPayment;
use App\Models\LeasePayment;
use App\Services\Booking\BookingRefundTaskService;
use App\Services\Invoice\InvoiceRefundTaskService;
use App\Services\Lease\LeaseDuplicateRefundTaskService;

/** TCK-3742 (P320.02) — l'encaissement à rembourser ouvre sa tâche ; rouverte si elle était close. */
class OpenDuplicateRefundTask
{
    public function __construct(
        private readonly BookingRefundTaskService $bookings,
        private readonly InvoiceRefundTaskService $invoices,
        private readonly LeaseDuplicateRefundTaskService $rents,
    ) {}

    public function handle(DuplicatePaymentReceived $event): void
    {
        if ($event->payable instanceof LeasePayment) {
            $this->rents->openFor($event->payable);

            return;
        }

        if (! $event->payable instanceof BookingPayment) {
            $this->invoices->openFor($event->payable->refresh());

            return;
        }

        $booking = $event->payable->booking()->first();
        if ($booking !== null) {
            $this->bookings->openForDuplicate($booking);
        }
    }
}
