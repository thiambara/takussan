<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\AgencyUpgradeRequest;
use App\Models\Enums\PlatformAbility;
use App\Models\User;
use Carbon\CarbonInterface;

/** TCK-3038 — les demandes de passage en agence en attente (`pending-count`), et la plus ancienne. */
final class UpgradeRequestsQueue implements ConsoleQueue
{
    public function key(): string
    {
        return 'upgrade_requests';
    }

    public function ability(): ?PlatformAbility
    {
        return null;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $row = AgencyUpgradeRequest::query()->pending()->toBase()
            ->selectRaw('COUNT(*) AS n, MIN(COALESCE(submitted_at, created_at)) AS oldest_at')->first();

        return new QueueMeasure(count: (int) $row->n, urgency: QueueMeasure::NORMAL, oldestAt: QueueMeasure::instant($row->oldest_at));
    }
}
