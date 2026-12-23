<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\AlertTrigger;
use App\Models\Enums\PlatformProfileLevel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3034 (ADR-0142 § 7, ADR-0047 § 1) — NON-FUITE : un déclenchement hors de la portée du niveau n'apparaît ni
 * dans l'index, ni dans ses totaux, ni dans `summary`, ni par `filter[event]`. Exploitation : tout niveau ;
 * Radar : support et au-dessus ; argent et sécurité : `super_admin` seul.
 */
class AlertTriggerScopeTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        foreach (['ops_queue_stalled', 'radar_source_listing_gone', 'super_admin_payout_approved', 'super_admin_impersonation_started'] as $event) {
            AlertTrigger::factory()->event($event)->create();
        }
    }

    public function test_viewer_ne_lit_que_l_exploitation(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Viewer);

        $this->assertLit(['ops_queue_stalled']);
        $this->getJson('/api/admin/alert-triggers?filter[event]=super_admin_impersonation_started')
            ->assertOk()->assertJsonPath('meta.total', 0)->assertJsonCount(0, 'data');
        $this->getJson('/api/admin/alert-triggers?filter[family]=securite')->assertOk()->assertJsonPath('meta.total', 0);
    }

    public function test_support_lit_l_exploitation_et_le_radar(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $this->assertLit(['ops_queue_stalled', 'radar_source_listing_gone']);
        $this->getJson('/api/admin/alert-triggers?filter[event]=super_admin_payout_approved')->assertOk()->assertJsonPath('meta.total', 0);
    }

    public function test_super_admin_lit_tout(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->assertLit(['ops_queue_stalled', 'radar_source_listing_gone', 'super_admin_payout_approved', 'super_admin_impersonation_started']);
    }

    public function test_seul_le_super_admin_acquitte(): void
    {
        $id = AlertTrigger::query()->where('event', 'ops_queue_stalled')->value('id');

        foreach ([PlatformProfileLevel::Viewer, PlatformProfileLevel::Support] as $niveau) {
            $this->agirEnOperateur($niveau);
            $this->postJson("/api/admin/alert-triggers/{$id}/acknowledge")->assertForbidden();
            $this->postJson('/api/admin/alert-triggers/acknowledge-all')->assertForbidden();
        }
        $this->assertSame(0, AlertTrigger::query()->whereNotNull('acknowledged_at')->count());

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->postJson("/api/admin/alert-triggers/{$id}/acknowledge")->assertOk()->assertJsonPath('data.state', 'seen');
    }

    /** Les déclenchements plus vieux que 30 jours sortent de la lecture par défaut, pas de `filter[since]`. */
    public function test_la_fenetre_par_defaut_est_de_trente_jours(): void
    {
        AlertTrigger::factory()->event('ops_health_degraded')->create(['triggered_at' => now()->subDays(40)]);
        $this->agirEnOperateur(PlatformProfileLevel::Viewer);

        $this->getJson('/api/admin/alert-triggers')->assertJsonPath('meta.total', 1);
        $this->getJson('/api/admin/alert-triggers?filter[since]='.now()->subDays(45)->toDateString())->assertJsonPath('meta.total', 2);
    }

    /** @param  list<string>  $events */
    private function assertLit(array $events): void
    {
        $index = $this->getJson('/api/admin/alert-triggers')->assertOk();
        $index->assertJsonPath('meta.total', count($events));
        $this->assertEqualsCanonicalizing($events, array_column($index->json('data'), 'event'));

        $this->getJson('/api/admin/alert-triggers/summary')->assertOk()->assertJsonPath('data.to_see', count($events));
        $latest = $this->getJson('/api/admin/alert-triggers/summary')->json('data.latest.event');
        $this->assertContains($latest, $events);
    }
}
