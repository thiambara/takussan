<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Enums\PlatformAbility;
use App\Models\User;
use App\Services\Radar\ClaimLinks;
use App\Services\Radar\RadarAdvertiserQueues;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * TCK-3060 (décision 3a) — les accords reçus dont le lien de réclamation expire dans {@see self::WITHIN_DAYS} jours ou
 * moins (un lien déjà expiré compris : il attend toujours un geste). Sous `platform.radar.publish` : la ligne du
 * super-admin, absente des autres niveaux. `due_at` : l'échéance la plus proche ({@see ClaimLinks::expiresAt()}).
 */
final class RadarClaimsExpiringQueue implements ConsoleQueue
{
    /** Le seuil de `deadline` de l'accueil (TCK-3038). */
    public const WITHIN_DAYS = 7;

    public function __construct(private readonly RadarAdvertiserQueues $queues, private readonly ClaimLinks $claimLinks) {}

    public function key(): string
    {
        return 'radar_claims_expiring';
    }

    public function ability(): ?PlatformAbility
    {
        return PlatformAbility::RadarPublish;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $query = $this->queues->consentedWithLinkExpiringBy(CarbonImmutable::instance($now)->addDays(self::WITHIN_DAYS));
        $count = (clone $query)->count();
        $issued = $count > 0
            ? (clone $query)->select(['claim_link_issued_at' => $this->queues->claimLinkIssuedAt()])->get()->min('claim_link_issued_at')
            : null;

        return new QueueMeasure(
            count: $count,
            urgency: $count > 0 ? QueueMeasure::DEADLINE : QueueMeasure::NORMAL,
            dueAt: $issued === null ? null : BaseResource::instantOnWire($this->claimLinks->expiresAt($issued)),
        );
    }
}
