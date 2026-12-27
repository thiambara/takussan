<?php

namespace App\Listeners\Payments;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Events\Payments\InvoiceSettledOnline;
use App\Models\Invoice;
use App\Services\Invoice\AvisDeLIndemniteReglee;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payments\SuiveursDuPaiement;

/** TCK-3740 (P320.01) — le client et l'émetteur de la facture, par la cloche et l'e-mail. */
class NotifyPartiesOfInvoicePayment
{
    public function __construct(
        private readonly NotificationService $notifications,
        private readonly SuiveursDuPaiement $suiveurs,
        private readonly AvisDeLIndemniteReglee $indemnite,
    ) {}

    public function handle(InvoiceSettledOnline $event): void
    {
        $invoice = Invoice::query()->with(['customer.user', 'issuer'])->find($event->invoiceId);
        if ($invoice === null) {
            return;
        }

        $target = NotificationTarget::of('invoice', $invoice->id);
        $params = [
            'amount' => NotificationRenderer::money($invoice->total_amount, $invoice->currency),
            'reference' => $invoice->reference_number ?? (string) $invoice->id,
        ];

        $customer = $invoice->customer;
        if ($customer?->user !== null) {
            $this->notifications->send($customer->user, NotificationCode::InvoicePaidOnline, $params, $target);
        }

        $params['customer'] = trim(($customer?->first_name ?? '').' '.($customer?->last_name ?? ''));
        foreach ($this->suiveurs->deLaFacture($invoice) as $user) {
            $this->notifications->send($user, NotificationCode::InvoicePaidOnlineStaff, $params, $target);
        }
        $this->indemnite->envoyer($invoice); // P355.01
    }
}
