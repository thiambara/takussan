<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\User;
use App\Services\Admin\PaymentSupervisionService;
use Carbon\CarbonInterface;

/** ADR-0159, point 7 — les trop-payés que la plateforme a encaissés et n'a pas rendus, sans borne de date. */
final class DuplicateRefundsQueue implements ConsoleQueue
{
    public function __construct(private readonly PaymentSupervisionService $supervision) {}

    public function key(): string
    {
        return 'duplicate_refunds';
    }

    public function ability(): ?PlatformAbility
    {
        return null;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $file = $this->supervision->duplicateRefundsQueue();

        return new QueueMeasure(
            ...QueueMeasure::amounts($file['amount']),
            count: $file['count'],
            urgency: QueueMeasure::HIGH,
            oldestAt: QueueMeasure::instant($file['oldest_at']),
        );
    }
}
