<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\RadarAdvertiser;
use App\Models\User;
use App\Services\Radar\RadarAdvertiserQueues;
use App\Services\Radar\RadarFollowUps;
use Carbon\CarbonInterface;

/**
 * TCK-3060 (décision 1a) — les annonceurs qui ont répondu et dont la réponse attend son issue : le `total` de
 * `filter[queue]=replied`. Une réponse se lit le jour même : `high` dès qu'il y en a une ; la plus ancienne d'abord.
 */
final class RadarRepliesQueue implements ConsoleQueue
{
    public function __construct(private readonly RadarAdvertiserQueues $queues, private readonly RadarFollowUps $followUps) {}

    public function key(): string
    {
        return 'radar_replies';
    }

    public function ability(): ?PlatformAbility
    {
        return PlatformAbility::RadarOperate;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $count = $this->queues->apply(RadarAdvertiser::query(), RadarAdvertiserQueues::REPLIED)->count();
        $oldest = $count > 0 ? $this->followUps->pendingReplies()->min('radar_consents.created_at') : null;

        return new QueueMeasure(
            count: $count,
            urgency: $count > 0 ? QueueMeasure::HIGH : QueueMeasure::NORMAL,
            oldestAt: QueueMeasure::instant($oldest),
        );
    }
}
