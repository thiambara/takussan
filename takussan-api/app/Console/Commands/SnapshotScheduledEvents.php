<?php

namespace App\Console\Commands;

use App\Services\Admin\ScheduledTaskInspector;
use Illuminate\Console\Command;
use Illuminate\Console\Scheduling\Schedule;

/**
 * TCK-3071 — écrit la liste des événements planifiés (tâche, expression, fuseau) que `GET admin/scheduler` lit. Le
 * `Schedule` n'est peuplé que sous artisan (`routes/console.php`, `withRouting(commands:)`) : la requête HTTP ne le voit
 * pas. Planifiée toutes les dix minutes ; un instantané de plus de 30 minutes se dit périmé (`meta.catalogue_stale`).
 */
class SnapshotScheduledEvents extends Command
{
    protected $signature = 'scheduler:snapshot';

    protected $description = 'Écrit en cache la liste des tâches planifiées que la console lit';

    public function handle(ScheduledTaskInspector $inspector, Schedule $schedule): int
    {
        $this->line('events: '.count($inspector->capturer($schedule)));

        return self::SUCCESS;
    }
}
