<?php

namespace Tests\Feature\Admin\Platform;

use App\Jobs\SendAdminAlert;
use App\Models\AlertRule;
use App\Models\AlertTrigger;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

/**
 * TCK-3034 (ADR-0142 § 7) — « Marquer vu » : idempotent (le premier qui a vu reste), par lot selon les filtres de
 * l'index, journalisé `super_admin_alert_acknowledged` — un événement hors du catalogue alertable.
 */
class AlertTriggerAcknowledgeTest extends TestCase
{
    use RefreshDatabase;

    /** AC8 — acquitter deux fois garde le premier `acknowledged_by` et le premier instant. */
    public function test_acquitter_deux_fois_garde_le_premier(): void
    {
        $declenchement = AlertTrigger::factory()->create();
        $premier = $this->actingAsRole('super_admin');
        $this->travelTo(now()->startOfMinute());
        $vu = $this->postJson("/api/admin/alert-triggers/{$declenchement->id}/acknowledge")->assertOk()
            ->assertJsonPath('data.state', 'seen')
            ->assertJsonPath('data.acknowledged_by.id', $premier->id)
            ->json('data.acknowledged_at');

        $this->travel(5)->minutes();
        $second = User::query()->findOrFail($this->actingAsRole('super_admin')->id);
        $this->postJson("/api/admin/alert-triggers/{$declenchement->id}/acknowledge")->assertOk()
            ->assertJsonPath('data.acknowledged_by.id', $premier->id)
            ->assertJsonPath('data.acknowledged_at', $vu);

        $this->assertNotSame($premier->id, $second->id);
        $this->assertSame(1, Activity::query()->where('event', 'super_admin_alert_acknowledged')->count());
    }

    /** AC8 — `acknowledge-all` avec `filter[family]=exploitation` n'acquitte que cette famille. */
    public function test_acquitter_tout_suit_les_filtres(): void
    {
        $exploitation = AlertTrigger::factory()->event('ops_queue_stalled')->create();
        $resolu = AlertTrigger::factory()->event('ops_health_degraded')->create(['resolved_at' => now(), 'resolution' => 'auto']);
        $securite = AlertTrigger::factory()->event('super_admin_user_blocked')->create();
        $this->actingAsRole('super_admin');

        $this->postJson('/api/admin/alert-triggers/acknowledge-all', ['filter' => ['family' => 'exploitation']])
            ->assertOk()->assertJsonPath('data.acknowledged', 1);

        $this->assertNotNull($exploitation->refresh()->acknowledged_at);
        $this->assertNull($resolu->refresh()->acknowledged_at, 'Un déclenchement réglé n\'est plus à voir.');
        $this->assertNull($securite->refresh()->acknowledged_at);
        $this->assertSame(1, Activity::query()->where('event', 'super_admin_alert_acknowledged')->count());
    }

    /** AC8 — le même filtre passé dans l'URL (`?filter[family]=exploitation`), comme l'index le lit. */
    public function test_acquitter_tout_lit_aussi_le_filtre_de_l_url(): void
    {
        $exploitation = AlertTrigger::factory()->event('ops_queue_stalled')->create();
        $securite = AlertTrigger::factory()->event('super_admin_user_blocked')->create();
        $this->actingAsRole('super_admin');

        $this->postJson('/api/admin/alert-triggers/acknowledge-all?filter[family]=exploitation')
            ->assertOk()->assertJsonPath('data.acknowledged', 1);

        $this->assertNotNull($exploitation->refresh()->acknowledged_at);
        $this->assertNull($securite->refresh()->acknowledged_at);
    }

    /** AC8 — l'acquittement est journalisé, et ce journal ne déclenche aucune alerte. */
    public function test_l_acquittement_ne_declenche_rien(): void
    {
        Queue::fake();
        // Une règle sur cet événement ne peut pas exister (catalogue) : on la force pour prouver le refus en aval.
        AlertRule::query()->insert(['event' => 'super_admin_alert_acknowledged', 'channels_json' => '["email"]', 'recipients_json' => '{"emails":["a@example.test"]}', 'is_active' => true, 'created_at' => now(), 'updated_at' => now()]);
        $declenchement = AlertTrigger::factory()->create();
        $this->actingAsRole('super_admin');

        $this->postJson("/api/admin/alert-triggers/{$declenchement->id}/acknowledge")->assertOk();

        $this->assertSame(1, AlertTrigger::query()->count());
        Queue::assertNotPushed(SendAdminAlert::class);
    }
}
