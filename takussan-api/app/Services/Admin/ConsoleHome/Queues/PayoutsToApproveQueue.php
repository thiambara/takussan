<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\PlatformPayout;
use App\Models\User;
use Carbon\CarbonInterface;

/**
 * TCK-3038 — les reversements `pending` d'une période close (`period_end` passée) : à approuver. Compte, montant net par
 * devise (P328.04), nombre d'agences ; le plus ancien est la fin de période la plus ancienne.
 */
final class PayoutsToApproveQueue implements ConsoleQueue
{
    public function key(): string
    {
        return 'payouts_to_approve';
    }

    public function ability(): ?PlatformAbility
    {
        return null;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $due = PlatformPayout::query()->pending()->whereDate('period_end', '<', $now->toDateString())->toBase();
        $row = $due->clone()
            ->selectRaw('COUNT(*) AS n, MIN(period_end) AS oldest_at, COUNT(DISTINCT agency_id) AS agencies, MAX(period_start) AS period')
            ->first();

        return new QueueMeasure(
            ...QueueMeasure::amounts($due->clone()->groupBy('currency')->selectRaw('currency, SUM(net_amount) AS amount')->pluck('amount', 'currency')->all()),
            count: (int) $row->n,
            urgency: QueueMeasure::NORMAL,
            oldestAt: QueueMeasure::instant($row->oldest_at),
            detail: ['agencies' => (int) $row->agencies, 'period' => $row->period !== null ? substr((string) $row->period, 0, 7) : null],
        );
    }
}
