<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\TaskPriority;
use App\Models\Task;
use App\Models\ThresholdAlert;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Collection;
use Tests\TestCase;

/**
 * TCK-1302 (P134.03) — `sort=priority` des tâches et `sort=severity` des alertes de seuil trient
 * par RANG, et non sur la chaîne : `ORDER BY priority DESC` rendait `medium, low, high`, et
 * `ORDER BY severity` rendait `critical, info, warning`.
 */
class TrisParRangTest extends TestCase
{
    use RefreshDatabase;

    /**
     * ADR-0144 — le tri se lit par l'admin d'une agence, sur ses tâches dans cette agence : dans `/app`, le
     * super-admin n'est que ses profils.
     */
    private function adminEtTaches(TaskPriority ...$priorites): Collection
    {
        $agency = Agency::factory()->create();
        $customer = Customer::factory()->create(['agency_id' => $agency->id]);
        $admin = $this->actingAsRole('agency_admin', ['agency' => $agency]);

        // « Mes tâches » : celles que l'admin a créées.
        return collect($priorites)->map(fn (TaskPriority $p) => Task::factory()->create([
            'priority' => $p, 'taskable_type' => Customer::class, 'taskable_id' => $customer->id,
            'created_by_id' => $admin->id,
        ]));
    }

    /** @return array<int,string> */
    private function lire(string $url, string $cle): array
    {
        return collect($this->getJson($url)->assertOk()->json('data'))->pluck($cle)->all();
    }

    public function test_les_taches_se_trient_par_rang_de_priorite(): void
    {
        $this->adminEtTaches(TaskPriority::Medium, TaskPriority::High, TaskPriority::Low);

        $this->assertSame(['low', 'medium', 'high'], $this->lire('/api/tasks?sort=priority', 'priority'));
        $this->assertSame(['high', 'medium', 'low'], $this->lire('/api/tasks?sort=-priority', 'priority'));
    }

    public function test_les_alertes_de_seuil_se_trient_par_rang_de_gravite(): void
    {
        $agency = Agency::factory()->create();
        foreach (['warning', 'critical', 'info'] as $gravite) {
            ThresholdAlert::create([
                'agency_id' => $agency->id,
                'metric' => 'unpaid_rate_percent',
                'operator' => '>',
                'threshold' => 10.0,
                'severity' => $gravite,
                'is_enabled' => true,
                'cooldown_hours' => 24,
            ]);
        }
        $this->actingAsRole('agency_admin', ['agency' => $agency]);

        $this->assertSame(['info', 'warning', 'critical'], $this->lire('/api/threshold-alerts?sort=severity', 'severity'));
        $this->assertSame(['critical', 'warning', 'info'], $this->lire('/api/threshold-alerts?sort=-severity', 'severity'));
    }

    public function test_les_taches_de_meme_priorite_se_departagent_dans_le_sens_du_tri(): void
    {
        $taches = $this->adminEtTaches(...array_fill(0, 4, TaskPriority::High));
        $taches->first()->update(['title' => 'Relue']);

        $ids = $taches->pluck('id')->sort()->values()->all();

        $this->assertSame(array_reverse($ids), $this->lire('/api/tasks?sort=-priority', 'id'));
        $this->assertSame($ids, $this->lire('/api/tasks?sort=priority', 'id'));
    }
}
