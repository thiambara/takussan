<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\User;
use App\Services\Radar\RadarFollowUps;
use Carbon\CarbonInterface;

/**
 * TCK-3038 — les annonceurs à relancer (le compteur `follow_ups_due` du tableau du Radar) ; une relance due l'est
 * aujourd'hui : `high` dès qu'il y en a une.
 */
final class RadarFollowUpsQueue implements ConsoleQueue
{
    public function __construct(private readonly RadarFollowUps $followUps) {}

    public function key(): string
    {
        return 'radar_follow_ups';
    }

    public function ability(): ?PlatformAbility
    {
        return PlatformAbility::RadarOperate;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $count = $this->followUps->due()->distinct()->count('radar_outreaches.radar_advertiser_id');
        $oldest = $count > 0 ? $this->followUps->due()->min('radar_outreaches.sent_at') : null;

        return new QueueMeasure(
            count: $count,
            urgency: $count > 0 ? QueueMeasure::HIGH : QueueMeasure::NORMAL,
            oldestAt: QueueMeasure::instant($oldest),
        );
    }
}
