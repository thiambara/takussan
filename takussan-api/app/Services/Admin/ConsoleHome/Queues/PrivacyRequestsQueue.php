<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\Enums\PrivacyRequestStatus;
use App\Models\PrivacyRequest;
use App\Models\User;
use Carbon\CarbonInterface;

/** TCK-3038 — les demandes de droits ouvertes ; `deadline` dès qu'une échéance légale tombe sous 7 jours. */
final class PrivacyRequestsQueue implements ConsoleQueue
{
    public const DEADLINE_WITHIN_DAYS = 7;

    public function key(): string
    {
        return 'privacy_requests';
    }

    public function ability(): ?PlatformAbility
    {
        return null;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $row = PrivacyRequest::query()
            ->whereIn('status', [PrivacyRequestStatus::Received->value, PrivacyRequestStatus::InProgress->value])
            ->toBase()
            ->selectRaw('COUNT(*) AS n, MIN(received_at) AS oldest_at, MIN(due_at) AS due_at')
            ->first();
        $proches = PrivacyRequest::query()->dueWithin(self::DEADLINE_WITHIN_DAYS)->count();

        return new QueueMeasure(
            count: (int) $row->n,
            urgency: $proches > 0 ? QueueMeasure::DEADLINE : QueueMeasure::NORMAL,
            oldestAt: QueueMeasure::instant($row->oldest_at),
            dueAt: QueueMeasure::instant($row->due_at),
        );
    }
}
