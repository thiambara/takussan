<?php

namespace App\Listeners\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Events\Lease\LeaseDepositRefunded;
use App\Models\User;
use App\Services\Lease\AvisAuxPartiesDuBail;
use App\Services\Notifications\NotificationRenderer;

/**
 * P355.03 (TCK-4053) — le bailleur apprend la restitution enregistrée sur son bail : la somme à rendre, celle retenue et son
 * motif. Rien quand il l'a enregistrée lui-même : la ligne le dit, le reversement manque quand il détenait la caution. Le locataire a son avis ({@see NotifyTenantOfDepositRefund}).
 */
class NotifyLandlordOfDepositRefund
{
    public function __construct(private readonly AvisAuxPartiesDuBail $avis) {}

    public function handle(LeaseDepositRefunded $event): void
    {
        $retenu = $event->retained > 0;
        $this->avis->auBailleur($event->lease, NotificationCode::LeaseDepositRefundedLandlord, [
            'amount' => NotificationRenderer::money($event->refunded, $event->payment->currency),
            'retained' => NotificationRenderer::money($event->retained, $event->payment->currency),
            // Nul : la phrase sans retenue. Une retenue sans motif garde sa phrase.
            'reason' => $retenu ? ($event->reason !== '' ? $event->reason : '—') : null,
        ], User::query()->find($event->payment->collector_id));
    }
}
