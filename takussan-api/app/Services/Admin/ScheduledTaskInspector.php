<?php

namespace App\Services\Admin;

use App\Http\Resources\Bases\BaseResource;
use App\Support\Jobs\CatalogueDesTaches;
use Carbon\CarbonImmutable;
use Cron\CronExpression;
use Illuminate\Console\Scheduling\Event;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * Le planificateur vu par la console (`GET admin/scheduler`).
 *
 * TCK-3071 (audit 13, décision 4a) — la liste part des ÉVÉNEMENTS PLANIFIÉS, joints à `scheduled_task_runs` : une
 * tâche qui ne tourne plus (planificateur arrêté, verrou orphelin, filtre qui la tait) n'écrit aucune ligne, et la page
 * qui ne lisait que la table ne pouvait pas la voir.
 *
 * ⚠ **La source n'est PAS `Schedule::events()` dans la requête.** `routes/console.php` n'est chargé que par le noyau
 * console (`withRouting(commands:)`) : mesuré le 2026-12-03, le noyau HTTP amorcé rend **0** événement. La suite de
 * tests amorce le noyau console (`Tests\CreatesApplication`) : lire le `Schedule` vivant passerait les tests et
 * rendrait une liste vide en production. La source est donc un INSTANTANÉ, écrit par `scheduler:snapshot` (planifiée
 * toutes les dix minutes, par le planificateur lui-même) sous {@see self::SNAPSHOT_KEY} ; absent ou plus vieux que
 * {@see self::SNAPSHOT_STALE_AFTER_MINUTES}, il rend `meta.catalogue_stale: true` plutôt que des retards inventés.
 */
class ScheduledTaskInspector
{
    /** TCK-801 (P19.05) — la fenêtre de la durée moyenne affichée par la console. */
    public const FENETRE_MOYENNE_JOURS = 7;

    /** TCK-3071 — l'instantané des événements planifiés. */
    public const SNAPSHOT_KEY = 'scheduler:events';

    public const SNAPSHOT_STALE_AFTER_MINUTES = 30;

    /** TCK-3071 — les derniers passages rendus par tâche. */
    public const PASSAGES_RENDUS = 7;

    /** TCK-3071 — la grâce avant « en retard » : max(5 min, 10 % de l'intervalle). */
    public const GRACE_MINIMALE_MINUTES = 5;

    /**
     * Le statut de la DERNIÈRE exécution, par sous-requête corrélée.
     *
     * ⚠ Ce n'est pas un agrégat, et ça ne peut pas en être un : `max(status)` sur une chaîne rendrait
     * un ordre ALPHABÉTIQUE — `skipped` > `running` > `finished` > `failed` —, c'est-à-dire un statut
     * qui n'est celui d'aucune exécution. Le tri se fait sur `last_run_at`, avec `id` en départage :
     * deux exécutions d'un même tick partagent l'horodatage à la seconde près.
     */
    private const DERNIER_STATUT = <<<'SQL'
        (
            select derniere.status
            from scheduled_task_runs as derniere
            where derniere.task = scheduled_task_runs.task
            order by derniere.last_run_at desc, derniere.id desc
            limit 1
        ) as last_status
        SQL;

    /**
     * TCK-3071 — écrit l'instantané des événements planifiés. Appelé par `scheduler:snapshot`, sous artisan : c'est là
     * seulement que le `Schedule` est peuplé. Un événement répété sous le même nom (le battement des six files) n'est
     * gardé qu'une fois.
     *
     * @return list<array{task: string, expression: string, timezone: string, enabled: bool}>
     */
    public function capturer(Schedule $schedule): array
    {
        $events = [];
        foreach ($schedule->events() as $event) {
            $task = ScheduledRunRecorder::nomDe($event);
            $events[$task] ??= [
                'task' => $task,
                'expression' => $event->expression,
                'timezone' => $this->fuseau($event),
                // Un filtre `when()` qui la tait (`ai:eval --all`, éteinte par défaut) : jamais « en retard ».
                'enabled' => $this->filtresPassent($event),
            ];
        }
        $events = array_values($events);

        Cache::forever(self::SNAPSHOT_KEY, ['at' => BaseResource::instantOnWire(now()), 'events' => $events]);

        return $events;
    }

    /**
     * @return array{data: list<array<string, mixed>>, meta: array<string, mixed>}
     */
    public function all(): array
    {
        $now = CarbonImmutable::now();
        $runs = $this->runs();
        $recents = $this->recents();
        $snapshot = Cache::get(self::SNAPSHOT_KEY);
        $events = is_array($snapshot) && is_array($snapshot['events'] ?? null) ? $snapshot['events'] : [];
        $catalogueAt = is_array($snapshot) ? ($snapshot['at'] ?? null) : null;
        $releveLe = $catalogueAt === null ? null : CarbonImmutable::parse($catalogueAt);
        $perime = $releveLe === null || $releveLe->lt($now->subMinutes(self::SNAPSHOT_STALE_AFTER_MINUTES));

        $rows = [];
        foreach ($events as $event) {
            $rows[$event['task']] = $this->ligne($event['task'], $event, $runs[$event['task']] ?? null, $recents[$event['task']] ?? [], $now);
        }
        // Une ligne sans événement planifié reste rendue, sans échéance. TCK-3446 (P292.04) — `retired` seulement si
        // l'instantané le prouve : frais, et relevé APRÈS le dernier passage. Une tâche neuve, déjà passée mais pas
        // encore relevée, garde l'état de son dernier statut.
        foreach ($runs as $task => $run) {
            $rows[$task] ??= $this->ligne($task, null, $run, $recents[$task] ?? [], $now, $perime ? null : $releveLe);
        }
        ksort($rows, SORT_STRING);
        $rows = array_values($rows);

        // Une tâche éteinte par son filtre (`enabled: false`, `ai:eval --all` par défaut) garde son état, mais ne
        // compte pas dans `meta` : sinon « jamais exécutée » ne redescendrait jamais à zéro en production. Une tâche
        // retirée (`state: retired`) n'a pas de compte : elle n'est que dans `total`.
        $states = array_count_values(array_column(array_filter($rows, fn (array $row): bool => $row['enabled'] !== false), 'state'));

        return [
            'data' => $rows,
            'meta' => [
                'total' => count($rows),
                'on_time' => $states['on_time'] ?? 0,
                'late' => $states['late'] ?? 0,
                'failed' => $states['failed'] ?? 0,
                'never_run' => $states['never_run'] ?? 0,
                'running' => $states['running'] ?? 0,
                'catalogue_at' => $catalogueAt,
                'catalogue_stale' => $perime,
            ],
        ];
    }

    /**
     * @param  array{task: string, expression: string, timezone: string, enabled?: bool}|null  $event
     * @param  object|null  $run
     * @param  list<array{status: string, started_at: string, duration_ms: ?int}>  $recents
     * @param  CarbonImmutable|null  $releveLe  l'heure de l'instantané frais où la tâche manque, `null` sinon
     * @return array<string, mixed>
     */
    private function ligne(string $task, ?array $event, $run, array $recents, CarbonImmutable $now, ?CarbonImmutable $releveLe = null): array
    {
        $entree = CatalogueDesTaches::entree($task);
        $lastRunAt = $run?->last_run_at === null ? null : CarbonImmutable::parse($run->last_run_at)->utc();
        $lastStatus = $run?->last_status;

        $nextDueAt = null;
        $lateSince = null;
        if ($event !== null) {
            $cron = new CronExpression($event['expression']);
            $tz = $event['timezone'];
            $nextDueAt = CarbonImmutable::instance($cron->getNextRunDate($now->setTimezone($tz), 0, false, $tz))->utc();
            $lateSince = ($event['enabled'] ?? true) ? $this->retardDepuis($cron, $tz, $lastRunAt, $now) : null;
        }

        $state = match (true) {
            $run === null => 'never_run',
            $releveLe !== null && $lastRunAt?->lt($releveLe) === true => 'retired',
            $lastStatus === 'running' => 'running',
            $lateSince !== null => 'late',
            $lastStatus === 'failed' => 'failed',
            default => 'on_time',
        };

        return [
            'task' => $task,
            'key' => $entree['key'] ?? null,
            'domain' => $entree['domain'] ?? null,
            'expression' => $event['expression'] ?? null,
            'timezone' => $event['timezone'] ?? null,
            'enabled' => $event === null ? null : (bool) ($event['enabled'] ?? true),
            'cadence' => $event === null ? null : self::cadence($event['expression']),
            // TCK-1116 (P94.01) — l'agrégat sort sans fuseau : un instant ADR-0018 (UTC, `DATE_ATOM`).
            'last_run_at' => $lastRunAt?->format(DATE_ATOM),
            'last_status' => $lastStatus,
            'next_due_at' => $nextDueAt?->format(DATE_ATOM),
            'state' => $state,
            'late_since' => $state === 'late' ? $lateSince?->format(DATE_ATOM) : null,
            'recent_runs' => $recents,
            // `avg()` ignore les NULL : une tâche dont aucune exécution n'a été mesurée sur la
            // fenêtre rend `null` — « pas de mesure », qui n'est pas « zéro milliseconde ».
            'average_duration_ms' => $run?->average_duration_ms !== null ? (int) $run->average_duration_ms : null,
        ];
    }

    /**
     * L'échéance précédente attendue est passée de plus que la grâce, et aucune exécution n'a eu lieu depuis :
     * `late_since` = cette échéance. Une tâche jamais exécutée n'est pas « en retard » ici (`never_run`).
     */
    private function retardDepuis(CronExpression $cron, string $tz, ?CarbonImmutable $lastRunAt, CarbonImmutable $now): ?CarbonImmutable
    {
        if ($lastRunAt === null) {
            return null;
        }
        $local = $now->setTimezone($tz);
        $precedente = CarbonImmutable::instance($cron->getPreviousRunDate($local, 0, true, $tz));
        $suivante = CarbonImmutable::instance($cron->getNextRunDate($precedente, 0, false, $tz));
        $intervalle = $precedente->diffInMinutes($suivante, true);
        $grace = max(self::GRACE_MINIMALE_MINUTES, $intervalle / 10);

        if ($lastRunAt->gte($precedente) || $local->lte($precedente->addSeconds((int) round($grace * 60)))) {
            return null;
        }

        return $precedente->utc();
    }

    /**
     * La cadence lisible d'une expression cron — `every_minutes` (`minutes`), `hourly` (`minute` : la minute de
     * l'heure), `daily` (`at` : « HH:MM »), `weekly` (`at`, `weekday` ISO 1 = lundi … 7 = dimanche), `monthly` (`at`,
     * `day`), sinon `cron`.
     *
     * @return array<string, int|string>
     */
    public static function cadence(string $expression): array
    {
        $parts = preg_split('/\s+/', trim($expression)) ?: [];
        if (count($parts) !== 5) {
            return ['kind' => 'cron'];
        }
        [$m, $h, $dom, $mon, $dow] = $parts;
        $num = fn (string $v): bool => ctype_digit($v);
        $at = fn (): string => sprintf('%02d:%02d', (int) $h, (int) $m);

        if ($h === '*' && $dom === '*' && $mon === '*' && $dow === '*') {
            if ($m === '*') {
                return ['kind' => 'every_minutes', 'minutes' => 1];
            }
            if (preg_match('/^\*\/(\d+)$/', $m, $pas)) {
                return ['kind' => 'every_minutes', 'minutes' => (int) $pas[1]];
            }
            if ($num($m)) {
                return ['kind' => 'hourly', 'minute' => (int) $m];
            }
        }
        if ($num($m) && $num($h) && $mon === '*') {
            if ($dom === '*' && $dow === '*') {
                return ['kind' => 'daily', 'at' => $at()];
            }
            if ($dom === '*' && $num($dow)) {
                return ['kind' => 'weekly', 'at' => $at(), 'weekday' => ((int) $dow) === 0 ? 7 : (int) $dow];
            }
            if ($num($dom) && $dow === '*') {
                return ['kind' => 'monthly', 'at' => $at(), 'day' => (int) $dom];
            }
        }

        return ['kind' => 'cron'];
    }

    /** @return array<string, object> */
    private function runs(): array
    {
        return DB::table('scheduled_task_runs')
            ->select(
                'task',
                DB::raw('max(last_run_at) as last_run_at'),
                // TCK-801 (P19.05) — la moyenne des 7 derniers jours, et non de tout l'historique :
                // une régression récente se voit au lieu de se diluer.
                DB::raw('avg(duration_ms) filter (where last_run_at >= ?) as average_duration_ms'),
                DB::raw(self::DERNIER_STATUT),
            )
            ->addBinding(now()->subDays(self::FENETRE_MOYENNE_JOURS), 'select')
            ->groupBy('task')
            ->get()
            ->keyBy('task')
            ->all();
    }

    /**
     * Les sept derniers passages de chaque tâche, du plus récent. `last_run_at` est écrit à la FIN du passage
     * (`ScheduledRunRecorder`) : le début se déduit de la durée quand elle est mesurée.
     *
     * @return array<string, list<array{status: string, started_at: string, duration_ms: ?int}>>
     */
    private function recents(): array
    {
        $rows = DB::query()
            ->fromSub(
                DB::table('scheduled_task_runs')->select('task', 'status', 'last_run_at', 'duration_ms')
                    ->selectRaw('row_number() over (partition by task order by last_run_at desc, id desc) as rang'),
                'passages',
            )
            ->where('rang', '<=', self::PASSAGES_RENDUS)
            ->orderBy('task')->orderBy('rang')
            ->get();

        $recents = [];
        foreach ($rows as $row) {
            $fin = Carbon::parse($row->last_run_at)->utc();
            $duree = $row->duration_ms === null ? null : (int) $row->duration_ms;
            $recents[$row->task][] = [
                'status' => (string) $row->status,
                'started_at' => ($duree === null ? $fin : $fin->copy()->subMilliseconds($duree))->format(DATE_ATOM),
                'duration_ms' => $duree,
            ];
        }

        return $recents;
    }

    private function fuseau(Event $event): string
    {
        $tz = $event->timezone ?? config('app.timezone', 'UTC');

        return $tz instanceof \DateTimeZone ? $tz->getName() : (string) $tz;
    }

    private function filtresPassent(Event $event): bool
    {
        try {
            return $event->filtersPass(app());
        } catch (\Throwable) {
            return true;
        }
    }
}
