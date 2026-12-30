<?php

namespace App\Listeners\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Events\Payments\DuplicatePaymentRefunded;
use App\Models\BookingPayment;
use App\Models\LeasePayment;
use App\Services\Lease\AvisAuxPartiesDuBail;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;

/** P352.02 — le payeur lit que son trop-payé est rendu, pas que son loyer l'est. Le bailleur n'y a rien perdu : aucun avis. */
class NotifyPayerOfDuplicateRefund
{
    public function __construct(private readonly AvisAuxPartiesDuBail $avis, private readonly NotificationService $notifications) {}

    public function handle(DuplicatePaymentRefunded $event): void
    {
        $payable = $event->payable;
        $piece = $payable instanceof BookingPayment ? $payable->booking : $payable;
        if ($piece === null) {
            return;
        }
        $params = [
            'amount' => NotificationRenderer::money($event->amount, $payable->currency),
            'reference' => (string) ($piece->reference_number ?? '#'.$piece->getKey()),
        ];

        if ($payable instanceof LeasePayment) {
            if ($payable->lease !== null) {
                $this->avis->auLocataire($payable->lease, NotificationCode::PaymentDuplicateRefunded, $params);
            }

            return;
        }

        $client = $piece->customer?->user;
        if ($client !== null) {
            $this->notifications->send($client, NotificationCode::PaymentDuplicateRefunded, $params, NotificationTarget::of($payable instanceof BookingPayment ? 'booking' : 'invoice', (int) $piece->getKey())->forAgency($piece->agency_id !== null ? (int) $piece->agency_id : null));
        }
    }
}
