<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\User;
use App\Services\Admin\ConversationReportThreads;
use Carbon\CarbonInterface;

/** TCK-3038 — les fils de conversation signalés encore à traiter (TCK-2859, TCK-3051). */
final class ConversationReportsQueue implements ConsoleQueue
{
    public function __construct(private readonly ConversationReportThreads $threads) {}

    public function key(): string
    {
        return 'conversation_reports';
    }

    public function ability(): ?PlatformAbility
    {
        return null;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $count = $this->threads->openCount();

        return new QueueMeasure(
            count: $count,
            urgency: QueueMeasure::NORMAL,
            oldestAt: $count > 0 ? QueueMeasure::instant($this->threads->oldestOpenAt()) : null,
        );
    }
}
