<?php

namespace App\Services\Admin\ConsoleHome\Queues;

use App\Models\Enums\PlatformAbility;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;

/** TCK-3038 — les tâches en échec (`failed_jobs`, la liste de la page) ; `high` si l'une a échoué dans l'heure. */
final class FailedJobsQueue implements ConsoleQueue
{
    public function key(): string
    {
        return 'failed_jobs';
    }

    public function ability(): ?PlatformAbility
    {
        return null;
    }

    public function measure(User $user, CarbonInterface $now): QueueMeasure
    {
        $row = DB::table('failed_jobs')
            ->selectRaw('COUNT(*) AS n, MIN(failed_at) AS oldest_at, COUNT(*) FILTER (WHERE failed_at >= ?) AS last_hour', [$now->copy()->subHour()])
            ->first();

        return new QueueMeasure(
            count: (int) $row->n,
            urgency: (int) $row->last_hour > 0 ? QueueMeasure::HIGH : QueueMeasure::NORMAL,
            oldestAt: QueueMeasure::instant($row->oldest_at),
        );
    }
}
