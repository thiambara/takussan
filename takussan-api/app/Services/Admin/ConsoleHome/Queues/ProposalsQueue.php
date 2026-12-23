<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\User;
use App\Services\Referentials\ReferentialProposals;
use Carbon\CarbonInterface;

/** TCK-3038 — les quartiers et équipements proposés, en attente (LE compte de {@see ReferentialProposals}). */
final class ProposalsQueue implements ConsoleQueue
{
    public function __construct(private readonly ReferentialProposals $proposals) {}

    public function key(): string
    {
        return 'proposals';
    }

    public function ability(): ?PlatformAbility
    {
        return null;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $counts = $this->proposals->compter();

        return new QueueMeasure(
            count: $counts['total'],
            urgency: QueueMeasure::LOW,
            oldestAt: $counts['total'] > 0 ? QueueMeasure::instant($this->proposals->plusAncienne()) : null,
            detail: ['neighborhoods' => $counts['neighborhood'], 'amenities' => $counts['amenity']],
        );
    }
}
