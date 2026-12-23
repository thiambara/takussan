<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\ScheduledTaskRunStatus;
use App\Models\ScheduledTaskRun;
use App\Services\Admin\ScheduledTaskInspector;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3071 (audit 13, décision 4a) — le planificateur voit la tâche qui ne tourne plus : la liste part des
 * événements planifiés (par l'instantané de `scheduler:snapshot`, la requête HTTP ne chargeant pas
 * `routes/console.php`), et chaque tâche dit son état — à l'heure, en retard depuis, échouée, jamais exécutée.
 */
class PlanificateurEtatDesTachesTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    /**
     * Un planificateur qui ne contient que les tâches du test, capturé par la commande, PUIS vidé : la requête lit
     * l'instantané comme en production, où le `Schedule` de la requête HTTP est vide (mesuré le 2026-12-03).
     *
     * @param  callable(Schedule): void  $definir
     */
    private function capturer(callable $definir): void
    {
        $this->app->make(Kernel::class)->bootstrap();
        $schedule = new Schedule;
        $definir($schedule);
        $this->app->instance(Schedule::class, $schedule);
        $this->artisan('scheduler:snapshot')->assertSuccessful();
        $this->app->instance(Schedule::class, new Schedule);
    }

    private function passage(string $task, string $at, ScheduledTaskRunStatus $status = ScheduledTaskRunStatus::Finished, ?int $ms = 100): void
    {
        ScheduledTaskRun::query()->create(['task' => $task, 'last_run_at' => $at, 'duration_ms' => $ms, 'status' => $status]);
    }

    /** AC4b + AC7 — par HTTP : jamais exécutée, en retard, à l'heure ; `meta` compte juste. */
    public function test_retard_jamais_executee_et_compte(): void
    {
        $this->travelTo('2026-12-03 14:00:00');
        // La dernière exécution date d'hier 08:00 : celle d'aujourd'hui 08:00 manque.
        $this->passage('leases:late-sweep', '2026-12-02 08:00:01');
        $this->passage('ops:minute', '2026-12-03 13:59:02');
        $this->capturer(function (Schedule $s): void {
            $s->command('leases:late-sweep')->dailyAt('08:00');
            $s->command('ops:never')->dailyAt('03:00');
            $s->command('ops:minute')->everyMinute();
        });

        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $reponse = $this->getJson('/api/admin/scheduler')->assertOk()
            ->assertJsonPath('meta.total', 3)
            ->assertJsonPath('meta.late', 1)
            ->assertJsonPath('meta.never_run', 1)
            ->assertJsonPath('meta.on_time', 1)
            ->assertJsonPath('meta.failed', 0)
            ->assertJsonPath('meta.catalogue_stale', false)
            ->assertJsonPath('meta.catalogue_at', '2026-12-03T14:00:00+00:00');
        $taches = collect($reponse->json('data'))->keyBy('task');

        $this->assertSame('late', $taches['leases:late-sweep']['state']);
        $this->assertSame('2026-12-03T08:00:00+00:00', $taches['leases:late-sweep']['late_since']);
        $this->assertSame('2026-12-04T08:00:00+00:00', $taches['leases:late-sweep']['next_due_at']);
        $this->assertSame(['kind' => 'daily', 'at' => '08:00'], $taches['leases:late-sweep']['cadence']);
        $this->assertSame('never_run', $taches['ops:never']['state']);
        $this->assertNull($taches['ops:never']['last_run_at']);
        $this->assertSame('on_time', $taches['ops:minute']['state']);
        $this->assertSame(['kind' => 'every_minutes', 'minutes' => 1], $taches['ops:minute']['cadence']);
    }

    /** AC7 — dans la grâce (08:04 pour 08:00) : à l'heure. */
    public function test_dans_la_grace_la_tache_est_a_l_heure(): void
    {
        $this->travelTo('2026-12-03 08:04:00');
        $this->capturer(fn (Schedule $s) => $s->command('leases:late-sweep')->dailyAt('08:00'));
        $this->passage('leases:late-sweep', '2026-12-02 08:00:01');

        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $this->getJson('/api/admin/scheduler')->assertOk()
            ->assertJsonPath('data.0.state', 'on_time')
            ->assertJsonPath('data.0.late_since', null)
            ->assertJsonPath('data.0.next_due_at', '2026-12-04T08:00:00+00:00');

        // Passée la grâce, l'exécution d'aujourd'hui 08:00 a eu lieu : à l'heure.
        $this->passage('leases:late-sweep', '2026-12-03 08:00:02');
        $this->travelTo('2026-12-03 14:00:00');
        $this->getJson('/api/admin/scheduler')->assertJsonPath('data.0.state', 'on_time');
    }

    /** AC8 — le statut est celui de la dernière exécution : échouée puis terminée → à l'heure ; 7 passages au plus. */
    public function test_l_etat_suit_la_derniere_execution_et_rend_sept_passages(): void
    {
        $this->travelTo('2026-12-03 14:00:30');
        $this->capturer(fn (Schedule $s) => $s->command('ops:minute')->everyMinute());
        for ($i = 9; $i >= 1; $i--) {
            $this->passage('ops:minute', now()->subMinutes($i)->toDateTimeString(), ScheduledTaskRunStatus::Failed);
        }
        $this->passage('ops:minute', '2026-12-03 14:00:01', ScheduledTaskRunStatus::Finished, 1000);

        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $ligne = $this->getJson('/api/admin/scheduler')->assertOk()->json('data.0');

        $this->assertSame('on_time', $ligne['state']);
        $this->assertSame('finished', $ligne['last_status']);
        $this->assertCount(7, $ligne['recent_runs']);
        $this->assertSame(['status' => 'finished', 'started_at' => '2026-12-03T14:00:00+00:00', 'duration_ms' => 1000], $ligne['recent_runs'][0]);
        $this->assertSame('failed', $ligne['recent_runs'][1]['status']);

        $this->passage('ops:minute', '2026-12-03 14:00:20', ScheduledTaskRunStatus::Failed);
        $this->getJson('/api/admin/scheduler')->assertJsonPath('data.0.state', 'failed')->assertJsonPath('meta.failed', 1);
    }

    /** Sans instantané (ou périmé) : `catalogue_stale`, et aucun retard ni « jamais exécutée » inventé. */
    public function test_sans_instantane_rien_n_est_invente(): void
    {
        $this->passage('ops:retiree', '2026-11-01 08:00:00');

        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $this->getJson('/api/admin/scheduler')->assertOk()
            ->assertJsonPath('meta.catalogue_stale', true)
            ->assertJsonPath('meta.catalogue_at', null)
            ->assertJsonPath('meta.never_run', 0)
            ->assertJsonPath('meta.late', 0)
            ->assertJsonPath('data.0.task', 'ops:retiree')
            ->assertJsonPath('data.0.state', 'on_time')
            ->assertJsonPath('data.0.next_due_at', null);

        $this->travelTo(now()->addHour());
        $this->capturer(fn (Schedule $s) => $s->command('ops:minute')->everyMinute());
        $this->travel(31)->minutes();
        $this->getJson('/api/admin/scheduler')->assertJsonPath('meta.catalogue_stale', true);
    }

    /** Une tâche éteinte par son filtre (`ai:eval --all` hors `ai.eval_nightly`) n'est jamais « en retard ». */
    public function test_une_tache_eteinte_n_est_pas_en_retard(): void
    {
        $this->travelTo('2026-12-03 14:00:00');
        $this->capturer(function (Schedule $s): void {
            $s->command('ops:off')->dailyAt('08:00')->when(fn (): bool => false);
            $s->command('ops:off-jamais')->dailyAt('08:00')->when(fn (): bool => false);
        });
        $this->passage('ops:off', '2026-11-20 08:00:01');

        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $this->getJson('/api/admin/scheduler')->assertOk()
            ->assertJsonPath('data.0.task', 'ops:off')
            ->assertJsonPath('data.0.enabled', false)
            ->assertJsonPath('data.0.state', 'on_time')
            ->assertJsonPath('data.1.state', 'never_run')
            // Éteintes : hors des comptes, sinon « jamais exécutée » resterait à 1 en production.
            ->assertJsonPath('meta.never_run', 0)
            ->assertJsonPath('meta.on_time', 0)
            ->assertJsonPath('meta.total', 2);
    }

    /** La cadence lisible des expressions du dépôt. */
    public function test_la_cadence_se_lit_de_l_expression(): void
    {
        $this->assertSame(['kind' => 'every_minutes', 'minutes' => 15], ScheduledTaskInspector::cadence('*/15 * * * *'));
        $this->assertSame(['kind' => 'hourly', 'minute' => 25], ScheduledTaskInspector::cadence('25 * * * *'));
        $this->assertSame(['kind' => 'weekly', 'at' => '09:00', 'weekday' => 1], ScheduledTaskInspector::cadence('0 9 * * 1'));
        $this->assertSame(['kind' => 'monthly', 'at' => '08:00', 'day' => 1], ScheduledTaskInspector::cadence('0 8 1 * *'));
        $this->assertSame(['kind' => 'cron'], ScheduledTaskInspector::cadence('0 8 1-7 * 1'));
    }
}
