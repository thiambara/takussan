<?php

namespace App\Listeners\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Events\Lease\LeaseActivated;
use App\Events\Lease\LeaseRenewed;
use App\Events\Lease\LeaseRentReviewed;
use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use App\Models\LeaseSignature;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;
use Illuminate\Contracts\Events\ShouldHandleEventsAfterCommit;
use Spatie\Activitylog\Models\Activity;

/**
 * P351.06 (TCK-4051) — la règle de la résiliation ({@see NotifyOnEarlyTermination}, TCK-3747) pour la révision et le
 * renouvellement : l'agent du bail, à défaut les administrateurs actifs de son agence, jamais l'auteur du geste. Cloche et
 * e-mail, sous les réglages de l'avis du locataire (`lease_rent_reviewed`, `lease_renewed`).
 *
 * Un renouvellement à signer n'engage encore personne : l'avis attend son activation, comme celui du bailleur.
 */
class NotifyAgencyOfRentChange implements ShouldHandleEventsAfterCommit
{
    public function __construct(private readonly NotificationService $notifications) {}

    public function handleReviewed(LeaseRentReviewed $event): void
    {
        $this->envoyer($event->lease, NotificationCode::LeaseRentReviewedAgency, [$event->actor->id], [
            'old' => NotificationRenderer::money($event->oldRent, $event->lease->currency),
            'new' => NotificationRenderer::money($event->newRent, $event->lease->currency),
            'effective_date' => $event->effectiveDate,
        ]);
    }

    public function handleRenewed(LeaseRenewed $event): void
    {
        if ($event->child->status === LeaseStatus::Active) {
            $this->renouvele($event->child, $event->parent, [$event->actor?->id]);
        }
    }

    /** Le renouvellement né actif n'émet pas `LeaseActivated` : l'un ou l'autre, jamais les deux. */
    public function handleActivated(LeaseActivated $event): void
    {
        $parent = $event->lease->renewed_from_lease_id !== null ? $event->lease->renewedFrom : null;
        if ($parent === null) {
            return;
        }

        // Qui l'a renouvelé, et qui vient de le faire signer : l'un et l'autre le savent.
        $signature = LeaseSignature::query()->where('lease_id', $event->lease->id)->latest('id')->first();
        $this->renouvele($event->lease, $parent, [
            Activity::query()->forSubject($event->lease)->where('event', 'lease_created')->value('causer_id'),
            $signature?->recorded_by_id ?? $signature?->user_id,
        ]);
    }

    /** @param  list<int|string|null>  $auteurs */
    private function renouvele(Lease $bail, Lease $parent, array $auteurs): void
    {
        $this->envoyer($bail, NotificationCode::LeaseRenewedAgency, $auteurs, [
            'start_date' => $bail->start_date?->toDateString(),
            'end_date' => $bail->end_date?->toDateString(),
            'old' => NotificationRenderer::money($parent->monthly_rent, $parent->currency),
            'new' => NotificationRenderer::money($bail->monthly_rent, $bail->currency),
        ]);
    }

    /**
     * @param  list<int|string|null>  $auteurs
     * @param  array<string, mixed>  $params
     */
    private function envoyer(Lease $bail, NotificationCode $code, array $auteurs, array $params): void
    {
        $bail->loadMissing(['agent', 'property']);
        $auteurs = array_map('intval', array_filter($auteurs));
        foreach (AdminsDeLAgence::membreSinonDestinataires($bail->agent, $bail->agency_id) as $membre) {
            if (in_array($membre->id, $auteurs, true) || $membre->id === $bail->landlord_id) {
                continue;
            }
            $this->notifications->send($membre, $code, $params + [
                'reference' => $bail->reference_number ?? '#'.$bail->id,
                'property' => $bail->property?->title,
            ], NotificationTarget::of('lease', $bail->id));
        }
    }
}
