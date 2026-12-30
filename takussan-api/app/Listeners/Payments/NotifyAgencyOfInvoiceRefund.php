<?php

namespace App\Listeners\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Events\Payments\InvoiceRefunded;
use App\Models\Invoice;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payments\SuiveursDuPaiement;

/** TCK-3746 (P320.04) — l'émetteur de la facture et les administrateurs actifs, par la cloche et l'e-mail. */
class NotifyAgencyOfInvoiceRefund
{
    public function __construct(
        private readonly NotificationService $notifications,
        private readonly SuiveursDuPaiement $suiveurs,
    ) {}

    public function handle(InvoiceRefunded $event): void
    {
        $invoice = Invoice::query()->with(['customer', 'issuer'])->find($event->invoiceId);
        if ($invoice === null) {
            return;
        }

        $params = [
            'amount' => NotificationRenderer::money($event->refundedPart, $invoice->currency),
            'reference' => $invoice->reference_number ?? (string) $invoice->id,
            'customer' => trim(($invoice->customer?->first_name ?? '').' '.($invoice->customer?->last_name ?? '')),
        ];
        foreach ($this->suiveurs->emetteurEtAdministrateurs($invoice) as $user) {
            $this->notifications->send($user, NotificationCode::InvoiceRefunded, $params, NotificationTarget::of('invoice', $invoice->id));
        }
    }
}
