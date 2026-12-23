<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\User;
use App\Services\Admin\PaymentSupervisionService;
use Carbon\CarbonInterface;

/** TCK-3038 — les webhooks de paiement traités sans rien apparier, sur 30 jours (la règle du résumé). */
final class WebhooksUnmatchedQueue implements ConsoleQueue
{
    public const WINDOW_DAYS = 30;

    public function __construct(private readonly PaymentSupervisionService $supervision) {}

    public function key(): string
    {
        return 'webhooks_unmatched';
    }

    public function ability(): ?PlatformAbility
    {
        return null;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $file = $this->supervision->unmatchedWebhooksQueue($now->copy()->subDays(self::WINDOW_DAYS));

        return new QueueMeasure(count: $file['count'], urgency: QueueMeasure::NORMAL, oldestAt: QueueMeasure::instant($file['oldest_at']));
    }
}
