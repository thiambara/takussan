<?php

namespace App\Services\Radar;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Enums\PlatformAbility;
use App\Models\Enums\RadarListingStage;
use App\Models\RadarAdvertiser;
use App\Models\RadarListing;
use App\Models\User;
use Carbon\CarbonImmutable;

/**
 * TCK-3060 (décision 7a) — l'état calculé d'un annonceur sur sa fiche : où il en est, depuis quand, le prochain geste, et
 * la file où la liste le range. UNE règle ordonnée, la première qui s'applique l'emporte :
 *
 * `do_not_contact` > `reply_to_read` > `consented` > `follow_up_due` > `awaiting` > `left_to_operator` > `to_contact` > `idle`.
 *
 * L'appartenance à une file se juge par {@see RadarAdvertiserQueues::contains()}, la définition de la liste : `queue` ne peut
 * pas la contredire. `next_action = publish` n'est rendu qu'au niveau qui porte `platform.radar.publish` (ADR-0047) : au
 * `support`, un accord reçu se suit par `remind_claim`, une annonce laissée n'a pas de geste.
 */
final class RadarAdvertiserState
{
    public function __construct(
        private readonly RadarAdvertiserQueues $queues,
        private readonly RadarFollowUps $followUps,
        private readonly ClaimLinks $claimLinks,
    ) {}

    /**
     * @return array{key: string, since: string|null, next_action: string|null, queue: string|null, claim_expires_at?: string|null}
     */
    public function of(RadarAdvertiser $advertiser, ?User $viewer): array
    {
        $canPublish = $viewer?->hasPlatformAbility(PlatformAbility::RadarPublish) === true;
        $id = $advertiser->getKey();

        if ($advertiser->do_not_contact_at !== null) {
            return self::state('do_not_contact', $advertiser->do_not_contact_at, null, null);
        }
        if ($this->queues->contains($advertiser, RadarAdvertiserQueues::REPLIED)) {
            $since = $this->followUps->pendingReplies()->where('radar_consents.radar_advertiser_id', $id)->min('radar_consents.created_at');

            return self::state('reply_to_read', $since, 'decide_reply', RadarAdvertiserQueues::REPLIED);
        }
        if ($this->queues->contains($advertiser, RadarAdvertiserQueues::CONSENTED)) {
            $row = RadarAdvertiser::query()->whereKey($id)
                ->select(['claim_link_issued_at' => $this->queues->claimLinkIssuedAt(), 'consent_confirmed_at' => $this->queues->latestConfirmedAt()])
                ->first();
            $issued = $row?->claim_link_issued_at;

            return self::state('consented', $row?->consent_confirmed_at, $canPublish ? 'publish' : 'remind_claim', RadarAdvertiserQueues::CONSENTED)
                + ['claim_expires_at' => $issued === null ? null : BaseResource::instantOnWire($this->claimLinks->expiresAt($issued))];
        }
        if ($this->queues->contains($advertiser, RadarAdvertiserQueues::FOLLOW_UP)) {
            $oldest = $this->followUps->due()->where('radar_outreaches.radar_advertiser_id', $id)->orderBy('radar_outreaches.sent_at')->first();
            $since = $oldest === null ? null : $this->followUps->dueAt($oldest);

            return self::state('follow_up_due', $since, 'follow_up', RadarAdvertiserQueues::FOLLOW_UP);
        }
        if ($this->queues->contains($advertiser, RadarAdvertiserQueues::AWAITING)) {
            $since = $this->followUps->awaiting()->where('radar_outreaches.radar_advertiser_id', $id)->max('radar_outreaches.sent_at');

            return self::state('awaiting', $since, null, RadarAdvertiserQueues::AWAITING);
        }
        if ($this->queues->contains($advertiser, RadarAdvertiserQueues::LEFT_TO_OPERATOR)) {
            return self::state('left_to_operator', null, $canPublish ? 'publish' : null, RadarAdvertiserQueues::LEFT_TO_OPERATOR);
        }
        if ($this->queues->contains($advertiser, RadarAdvertiserQueues::TO_CONTACT)) {
            $since = RadarListing::query()->where('radar_advertiser_id', $id)->where('stage', RadarListingStage::Reviewed->value)->min('created_at');

            return self::state('to_contact', $since, 'prepare_message', RadarAdvertiserQueues::TO_CONTACT);
        }

        return self::state('idle', null, null, null);
    }

    /** @return array{key: string, since: string|null, next_action: string|null, queue: string|null} */
    private static function state(string $key, mixed $since, ?string $nextAction, ?string $queue): array
    {
        return [
            'key' => $key,
            'since' => $since === null ? null : BaseResource::instantOnWire(CarbonImmutable::parse($since)),
            'next_action' => $nextAction,
            'queue' => $queue,
        ];
    }
}
