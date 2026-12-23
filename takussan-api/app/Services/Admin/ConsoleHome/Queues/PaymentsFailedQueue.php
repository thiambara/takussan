<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\User;
use App\Services\Admin\PaymentSupervisionService;
use Carbon\CarbonInterface;

/** TCK-3038 — les paiements en échec de la fenêtre par défaut de la page « Paiements » (30 jours). */
final class PaymentsFailedQueue implements ConsoleQueue
{
    public const WINDOW_DAYS = 30;

    public function __construct(private readonly PaymentSupervisionService $supervision) {}

    public function key(): string
    {
        return 'payments_failed';
    }

    public function ability(): ?PlatformAbility
    {
        return null;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $file = $this->supervision->failedQueue($now->copy()->subDays(self::WINDOW_DAYS), $now);

        return new QueueMeasure(
            count: $file['count'],
            urgency: QueueMeasure::HIGH,
            oldestAt: QueueMeasure::instant($file['oldest_at']),
            amount: QueueMeasure::amount($file['amount']),
        );
    }
}
