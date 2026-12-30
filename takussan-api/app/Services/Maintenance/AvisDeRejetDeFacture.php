<?php

namespace App\Services\Maintenance;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\ServiceProviderBill;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;

/** TCK-3706 (P314.01) — le prestataire apprend que sa facture est rejetée, avec le motif, et où la corriger. */
final class AvisDeRejetDeFacture
{
    public function __construct(private readonly NotificationService $notifications) {}

    public function prevenir(ServiceProviderBill $facture): void
    {
        $prestataire = $facture->provider;
        if ($prestataire === null) {
            return;
        }

        $this->notifications->send($prestataire, NotificationCode::ServiceProviderBillRejected, [
            'reference' => $facture->reference_number,
            'amount' => NotificationRenderer::money($facture->amount, $facture->currency),
            'request' => (string) $facture->maintenanceRequest?->title,
            'reason' => (string) $facture->rejection_reason,
        ], NotificationTarget::of('provider_bills'), agencyId: $facture->agency_id !== null ? (int) $facture->agency_id : null);
    }
}
