<?php

namespace App\Listeners\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Events\Lease\LeaseRenewed;
use App\Models\Enums\LeaseStatus;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;
use Illuminate\Contracts\Events\ShouldHandleEventsAfterCommit;

/**
 * TCK-3753 (P321.07) — le bailleur du bail apprend qu'on l'a renouvelé pour lui : nouvelles dates, loyer, et le lien vers
 * le nouveau bail ; sous l'interrupteur de l'avis du locataire (`lease_renewed`, {@see NotifyTenantOfRenewal}).
 *
 * Rien quand il renouvelle lui-même, ni quand le bail attend une signature : la demande de signature l'avertit, et le
 * bail n'engage encore personne. L'événement part DANS la transaction du renouvellement : l'écouteur attend le COMMIT.
 */
class NotifyLandlordOfRenewal implements ShouldHandleEventsAfterCommit
{
    public function __construct(private readonly NotificationService $notifications) {}

    public function handle(LeaseRenewed $event): void
    {
        $lease = $event->child->loadMissing(['landlord', 'property']);
        $landlord = $lease->landlord;
        if ($lease->status !== LeaseStatus::Active || $landlord === null || $landlord->is($event->actor)) {
            return;
        }

        $this->notifications->send($landlord, NotificationCode::LeaseRenewedLandlord, [
            'reference' => $lease->reference_number ?? '#'.$lease->id,
            'property' => $lease->property?->title,
            'start_date' => $lease->start_date?->toDateString(),
            'end_date' => $lease->end_date?->toDateString(),
            'rent' => NotificationRenderer::money($lease->monthly_rent, $lease->currency),
        ], NotificationTarget::of('lease', $lease->id));
    }
}
