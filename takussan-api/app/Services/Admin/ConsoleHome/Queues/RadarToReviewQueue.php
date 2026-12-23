<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\Enums\RadarListingStage;
use App\Models\RadarListing;
use App\Models\User;
use Carbon\CarbonInterface;

/**
 * TCK-3060 — les annonces extraites qui attendent leur relecture : le `total` de `GET listings?filter[stage]=extracted`.
 * `normal` : rien n'expire, la plus ancienne saisie d'abord.
 */
final class RadarToReviewQueue implements ConsoleQueue
{
    public function key(): string
    {
        return 'radar_to_review';
    }

    public function ability(): ?PlatformAbility
    {
        return PlatformAbility::RadarOperate;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $row = RadarListing::query()->where('stage', RadarListingStage::Extracted->value)
            ->toBase()
            ->selectRaw('COUNT(*) AS n, MIN(created_at) AS oldest_at')
            ->first();

        return new QueueMeasure(
            count: (int) $row->n,
            urgency: QueueMeasure::NORMAL,
            oldestAt: QueueMeasure::instant($row->oldest_at),
        );
    }
}
