<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\PrivacyRequest;
use App\Models\User;
use Carbon\CarbonInterface;

/**
 * TCK-3038 — les demandes de droits à traiter ; `deadline` dès qu'il y en a une.
 *
 * TCK-3089 (décision 6a) — la file compte les demandes OUVERTES dont l'échéance tombe sous 7 jours OU est dépassée,
 * par le seul calcul de l'échéance ({@see PrivacyRequest::scopeDueWithin()}) — celui du filtre
 * `filter[due_within]=7` de `/super-admin/privacy-requests?echeance=7` : le nombre affiché est celui qu'on trouve en
 * cliquant. Compte, plus ancienne et échéance la plus proche viennent du MÊME ensemble.
 */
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
            ->dueWithin(self::DEADLINE_WITHIN_DAYS)
            ->toBase()
            ->selectRaw('COUNT(*) AS n, MIN(received_at) AS oldest_at, MIN(due_at) AS due_at')
            ->first();
        $count = (int) $row->n;

        return new QueueMeasure(
            count: $count,
            urgency: $count > 0 ? QueueMeasure::DEADLINE : QueueMeasure::NORMAL,
            oldestAt: QueueMeasure::instant($row->oldest_at),
            dueAt: QueueMeasure::instant($row->due_at),
        );
    }
}
