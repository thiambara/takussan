<?php

namespace App\Services\Crm;

use App\Models\PropertyVisit;
use App\Models\Task;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * TCK-4040 (P350.03) — la relance encore ouverte née d'une visite (`tasks.visit_id`), telle que ce lecteur peut la lire :
 * sa date s'il lit la tâche, sinon seulement qu'elle existe. Celle qu'il lit passe avant celle qu'il ne lit pas.
 */
final class RelanceDeLaVisite
{
    /** @return array{due_at: Carbon|null}|null */
    public static function pour(User $user, PropertyVisit $visite): ?array
    {
        $relances = Task::query()
            ->where('visit_id', $visite->getKey())
            ->whereIn('status', Task::OPEN_STATUSES)
            ->orderBy('due_at')->orderBy('id')->get();
        $lue = $relances->first(fn (Task $relance): bool => $user->can('view', $relance));

        return $relances->isEmpty() ? null : ['due_at' => $lue?->due_at];
    }
}
