<?php

namespace App\Services\Crm;

use App\Models\Task;
use App\Models\User;
use App\Policies\TaskPolicy;
use App\Services\Lecture\TachesLisibles;

/**
 * P257.05 (TCK-3127, ADR-0139) — ce que l'appelant peut faire d'une tâche : la modifier (cocher,
 * reporter, réassigner) et la supprimer. L'écran le refaisait sur l'assigné et le créateur, et retirait
 * au remplaçant d'un absent les gestes que l'ADR-0035 § 3 lui donne.
 *
 * Deux faces de la même règle, éprouvées ensemble par `AgentAbsenceTest` : {@see self::pour()} rend le
 * verdict de {@see TaskPolicy}, {@see self::pourLaPage()} celui de sa forme SQL
 * ({@see TachesLisibles::restreindre()}, la règle de `participe`), en un nombre fixe de requêtes.
 */
final class GestesDeLaTache
{
    /** @return array{update: bool, delete: bool} */
    public function pour(User $user, Task $task): array
    {
        return ['update' => $user->can('update', $task), 'delete' => $user->can('delete', $task)];
    }

    /**
     * Les tâches sont relues par leur clé : la ligne d'une liste réduite (`fields[tasks]=…`) ne porte
     * pas forcément les colonnes dont le verdict dépend.
     *
     * @param  list<int>  $ids
     * @return array<int, array{update: bool, delete: bool}>
     */
    public function pourLaPage(User $user, array $ids): array
    {
        $enConsole = $user->agitEnConsole();
        $auteurs = $ids === [] ? collect()
            : TachesLisibles::restreindre(Task::query()->whereKey($ids), $user)->pluck('created_by_id', 'id');

        $gestes = [];
        foreach ($ids as $id) {
            $participe = $auteurs->has($id);
            $gestes[$id] = [
                'update' => $participe,
                'delete' => $participe && ($enConsole || (int) $auteurs->get($id) === (int) $user->id),
            ];
        }

        return $gestes;
    }
}
