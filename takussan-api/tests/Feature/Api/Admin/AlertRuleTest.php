<?php

namespace Tests\Feature\Api\Admin;

use App\Domain\Alerts\AlertableEvents;
use App\Http\Resources\Bases\BaseResource;
use App\Jobs\SendAdminAlert;
use App\Models\AlertRule;
use App\Models\AlertTrigger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

class AlertRuleTest extends TestCase
{
    use RefreshDatabase;

    public function test_unknown_event_is_rejected(): void
    {
        $this->actingAsRole('super_admin');
        $this->postJson('/api/admin/alert-rules', [
            'event' => 'unknown_event',
            'channels' => ['slack'],
            'recipients' => ['webhooks' => ['https://hooks.example.test/x']],
            'is_active' => true,
        ])->assertUnprocessable();
    }

    public function test_sensitive_activity_dispatches_async_alert_without_target_email(): void
    {
        Queue::fake();
        $actor = $this->actingAsRole('super_admin');
        AlertRule::create([
            'event' => 'super_admin_impersonation_started',
            'channels_json' => ['slack'],
            'recipients_json' => ['webhooks' => ['https://hooks.example.test/x']],
            'is_active' => true,
        ]);

        activity('User')
            ->causedBy($actor)
            ->withProperties(['target_email' => 'target@example.test'])
            ->event('super_admin_impersonation_started')
            ->log('impersonation');

        Queue::assertPushed(SendAdminAlert::class, function (SendAdminAlert $job) {
            $payload = json_encode($job->alert);

            return str_contains($payload, 'super_admin_impersonation_started')
                && ! str_contains($payload, 'target@example.test');
        });
    }

    public function test_test_endpoint_prefixes_message_and_failure_count_can_increment(): void
    {
        Queue::fake();
        $this->actingAsRole('super_admin');
        $created = $this->postJson('/api/admin/alert-rules', [
            'event' => 'super_admin_setting_updated',
            'channels' => ['email'],
            'recipients' => ['emails' => ['ops@example.test']],
            'is_active' => true,
        ])->assertCreated();
        $rule = AlertRule::findOrFail($created->json('data.id'));

        $this->postJson("/api/admin/alert-rules/{$rule->id}/test")->assertOk();

        Queue::assertPushed(SendAdminAlert::class, fn (SendAdminAlert $job) => str_starts_with($job->alert['message'], '[TEST]'));

        (new SendAdminAlert($rule->id, ['message' => 'x']))->failed();
        $this->assertSame(1, $rule->refresh()->failure_count);
        $this->assertTrue(Activity::query()->where('event', 'super_admin_alert_rule_created')->exists());
    }

    /** TCK-3034 AC9 — `is_active: false` coupe la règle (plus de déclenchement pour elle) ; un PATCH sans la clé garde l'état. */
    public function test_is_active_coupe_la_regle_et_un_patch_sans_la_cle_le_garde(): void
    {
        Queue::fake();
        $actor = $this->actingAsRole('super_admin');
        $rule = AlertRule::create([
            'event' => 'super_admin_user_blocked',
            'channels_json' => ['email'],
            'recipients_json' => ['emails' => ['ops@example.test']],
            'is_active' => true,
        ]);

        $this->patchJson("/api/admin/alert-rules/{$rule->id}", ['is_active' => false])
            ->assertOk()->assertJsonPath('data.is_active', false);
        $this->patchJson("/api/admin/alert-rules/{$rule->id}", ['channels' => ['email']])
            ->assertOk()->assertJsonPath('data.is_active', false);

        activity('User')->causedBy($actor)->performedOn($actor)->event('super_admin_user_blocked')->log('super_admin_user_blocked');

        $this->assertSame(0, AlertTrigger::query()->count());
        Queue::assertNotPushed(SendAdminAlert::class);
    }

    /** TCK-3034 — l'index des règles dit la famille de chaque clé, et quand chaque règle a sonné pour la dernière fois. */
    public function test_l_index_porte_les_familles_et_le_dernier_declenchement(): void
    {
        Queue::fake();
        $this->actingAsRole('super_admin');
        $rule = AlertRule::create([
            'event' => 'ops_queue_stalled',
            'channels_json' => ['email'],
            'recipients_json' => ['emails' => ['ops@example.test']],
            'is_active' => true,
        ]);
        $silencieuse = AlertRule::create([
            'event' => 'ops_queue_stalled',
            'channels_json' => ['email'],
            'recipients_json' => ['emails' => []],
            'is_active' => false,
        ]);
        activity('Ops')->event('ops_queue_stalled')->log('ops_queue_stalled');

        $reponse = $this->getJson('/api/admin/alert-rules')->assertOk();

        $this->assertSame(AlertableEvents::keys(), $reponse->json('catalogue'));
        $this->assertSame('exploitation', $reponse->json('catalogue_families.ops_queue_stalled'));
        $this->assertSame('argent', $reponse->json('catalogue_families.super_admin_payout_approved'));
        $this->assertSame('radar', $reponse->json('catalogue_families.radar_withdrawal_proposed'));
        $this->assertSame('securite', $reponse->json('catalogue_families.super_admin_impersonation_started'));
        $regles = collect($reponse->json('data'))->keyBy('id');
        $this->assertSame(
            BaseResource::instantOnWire(AlertTrigger::query()->sole()->triggered_at),
            $regles[$rule->id]['last_fired_at'],
        );
        $this->assertNull($regles[$rule->id]['last_failure']);
        $this->assertNull($regles[$silencieuse->id]['last_fired_at']);
    }

    /** TCK-3034 — chaque clé du catalogue a une famille connue ; seules les trois alertes d'état se règlent seules. */
    public function test_chaque_cle_du_catalogue_a_une_famille(): void
    {
        // La table entière, écrite : une clé ajoutée au catalogue sans être rangée ici rougit (le défaut de
        // `family()` la cacherait en `securite` sans bruit).
        $this->assertSame([
            'super_admin_impersonation_started' => 'securite',
            'super_admin_impersonation_stopped' => 'securite',
            'super_admin_agency_suspended' => 'securite',
            'super_admin_agency_reinstated' => 'securite',
            'super_admin_agency_reopened' => 'securite',
            'super_admin_agency_admin_named' => 'securite',
            'super_admin_user_blocked' => 'securite',
            'super_admin_user_reactivated' => 'securite',
            'super_admin_user_erasure_requested' => 'securite',
            'super_admin_password_reset_forced' => 'securite',
            'super_admin_2fa_reset' => 'securite',
            'super_admin_sessions_revoked' => 'securite',
            'super_admin_account_unlocked' => 'securite',
            'super_admin_data_export_requested' => 'securite',
            'two_factor_disabled' => 'securite',
            'super_admin_invited' => 'securite',
            'super_admin_operator_revoked' => 'securite',
            'super_admin_operator_level_changed' => 'securite', // TCK-3088 — changer le niveau d'un opérateur
            'super_admin_setting_updated' => 'securite',
            'super_admin_feature_flag_updated' => 'securite',
            'super_admin_integration_updated' => 'securite',
            'super_admin_payout_approved' => 'argent',
            'super_admin_payout_marked_paid' => 'argent',
            'super_admin_payout_cancelled' => 'argent',
            'super_admin_payout_period_closed' => 'argent',
            'ops_failed_jobs_spike' => 'exploitation',
            'ops_queue_stalled' => 'exploitation',
            'ops_health_degraded' => 'exploitation',
            'ops_critical_job_failed' => 'exploitation',
            'webhook_processing_failed' => 'exploitation',
            'radar_source_listing_gone' => 'radar',
            'radar_withdrawal_proposed' => 'radar',
            'privacy_request_due_soon' => 'securite', // TCK-3089 — une demande de droits à échéance proche
        ], collect(AlertableEvents::keys())->mapWithKeys(fn (string $e): array => [$e => AlertableEvents::family($e)])->all());
        $this->assertSame(
            ['ops_failed_jobs_spike', 'ops_queue_stalled', 'ops_health_degraded'],
            array_values(array_filter(AlertableEvents::keys(), [AlertableEvents::class, 'isState'])),
        );
        $this->assertFalse(AlertableEvents::has('super_admin_alert_acknowledged'));
    }

    /** TCK-3448 (P292.05) — une règle sur un événement sorti du catalogue se dit, et son test est refusé ; elle se coupe, se répare et se supprime. */
    public function test_une_regle_sur_un_evenement_retire_se_dit_et_ne_se_teste_plus(): void
    {
        Queue::fake();
        $this->actingAsRole('super_admin');
        $attributs = ['channels_json' => ['email'], 'recipients_json' => ['emails' => ['ops@example.test']], 'is_active' => true];
        $retiree = AlertRule::create(['event' => 'ops_ancien_evenement'] + $attributs);
        $connue = AlertRule::create(['event' => 'ops_queue_stalled'] + $attributs);

        $regles = collect($this->getJson('/api/admin/alert-rules')->assertOk()->json('data'))->keyBy('id');
        $this->assertFalse($regles[$retiree->id]['event_known']);
        $this->assertTrue($regles[$retiree->id]['is_active'], 'aucune règle ne se modifie d\'office');
        $this->assertTrue($regles[$connue->id]['event_known']);

        $this->postJson("/api/admin/alert-rules/{$retiree->id}/test")
            ->assertUnprocessable()
            ->assertJsonPath('code', 'alert_rule.event_unknown')
            ->assertJsonPath('message', __('errors.alert_rule.event_unknown'));
        Queue::assertNothingPushed();
        $this->postJson("/api/admin/alert-rules/{$connue->id}/test")->assertOk();
        Queue::assertPushed(SendAdminAlert::class, 1);

        $this->patchJson("/api/admin/alert-rules/{$retiree->id}", ['is_active' => false])
            ->assertOk()->assertJsonPath('data.is_active', false)->assertJsonPath('data.event_known', false);
        $this->patchJson("/api/admin/alert-rules/{$retiree->id}", ['event' => 'ops_health_degraded'])
            ->assertOk()->assertJsonPath('data.event_known', true);
        $this->postJson("/api/admin/alert-rules/{$retiree->id}/test")->assertOk();

        $autre = AlertRule::create(['event' => 'ops_ancien_evenement'] + $attributs);
        $this->deleteJson("/api/admin/alert-rules/{$autre->id}")->assertNoContent();
    }

    /** P330.04 — le journal dit combien d'adresses et de webhooks sont entrés et sortis, et n'en écrit aucun. */
    public function test_le_journal_compte_les_destinataires_changes_sans_les_nommer(): void
    {
        Queue::fake();
        $this->actingAsRole('super_admin');
        $rule = AlertRule::create([
            'event' => 'ops_queue_stalled',
            'channels_json' => ['email', 'slack'],
            'recipients_json' => ['emails' => ['ops@example.test', 'astreinte@example.test'], 'webhooks' => ['https://hooks.slack.com/services/un']],
            'is_active' => true,
        ]);

        $this->patchJson("/api/admin/alert-rules/{$rule->id}", ['recipients' => [
            'emails' => ['ops@example.test', 'nuit@example.test', 'jour@example.test'],
            'webhooks' => [],
        ]])->assertOk();

        $trace = Activity::query()->where('event', 'super_admin_alert_rule_updated')->sole();
        $this->assertEquals([
            'event' => 'ops_queue_stalled', 'action' => 'updated',
            'emails_added' => 2, 'emails_removed' => 1, 'webhooks_added' => 0, 'webhooks_removed' => 1,
        ], $trace->properties->all());
        $ligne = (string) json_encode($trace->getAttributes());
        $this->assertStringNotContainsString('example.test', $ligne);
        $this->assertStringNotContainsString('hooks.slack.com', $ligne);
    }
}
