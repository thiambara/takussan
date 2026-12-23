<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\User;
use App\Services\Admin\UnifiedModerationService;
use Carbon\CarbonInterface;

/**
 * TCK-3038 — la modération, en dossiers (TCK-3050), ventilée biens / avis. Le `support` la LIT (décider reste au
 * `super_admin`) : `low` pour lui, `normal` pour qui décide.
 */
final class ModerationQueue implements ConsoleQueue
{
    public function __construct(private readonly UnifiedModerationService $moderation) {}

    public function key(): string
    {
        return 'moderation';
    }

    public function ability(): ?PlatformAbility
    {
        return PlatformAbility::ModerationView;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $counts = $this->moderation->countDossiers();
        $total = $counts['property'] + $counts['review'];

        return new QueueMeasure(
            count: $total,
            urgency: $user->agitEnConsole() ? QueueMeasure::NORMAL : QueueMeasure::LOW,
            oldestAt: $total > 0 ? QueueMeasure::instant($this->moderation->oldestDossierAt()) : null,
            detail: ['properties' => $counts['property'], 'reviews' => $counts['review']],
        );
    }
}
