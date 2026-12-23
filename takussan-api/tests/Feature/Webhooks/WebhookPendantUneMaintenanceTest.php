<?php

namespace Tests\Feature\Webhooks;

use App\Models\AppNotification;
use App\Models\Enums\PaymentStatus;
use App\Models\IntegrationWebhookLog;
use App\Models\LeasePayment;
use App\Models\MaintenanceWindow;
use App\Models\NotificationDeliveryAttempt;
use App\Services\Notifications\Sms\SmsResult;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\Sanctum;
use Tests\Support\LeaseDueFixture;
use Tests\TestCase;

/**
 * TCK-3320 (P276.05) — ce que devient l'appel d'un fournisseur pendant une fenêtre de maintenance. En lecture seule,
 * il se traite comme d'ordinaire : le locataire a payé, l'échéance se solde. En arrêt complet, il est refusé en 503
 * APRÈS avoir été authentifié et écrit au journal : la ligne, marquée `maintenance.in_progress`, se rejoue.
 */
class WebhookPendantUneMaintenanceTest extends TestCase
{
    use LeaseDueFixture;
    use RefreshDatabase;

    private LeasePayment $echeance;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();

        // Le checkout s'ouvre AVANT la fenêtre.
        $bail = $this->leaseDue();
        $this->echeance = $bail['payment'];
        $this->fakeWave();
        Sanctum::actingAs($bail['tenant']);
        $this->postJson("/api/lease-payments/{$this->echeance->id}/initiate", ['provider' => 'wave'])->assertOk();
        $this->app['auth']->forgetGuards();
    }

    public function test_en_lecture_seule_le_webhook_solde_l_echeance(): void
    {
        $this->fenetre('read_only');

        $this->waveWebhook('spy_txn_1', 150_000)->assertOk();

        $this->assertSame(PaymentStatus::Paid, $this->echeance->fresh()->status);
        $this->assertSame(IntegrationWebhookLog::STATUS_PROCESSED, IntegrationWebhookLog::query()->sole()->status);
        // Le reste de la fenêtre tient : une écriture ordinaire est refusée.
        $this->actingAsRole('agency_admin');
        $this->postJson('/api/properties', [])->assertStatus(503);
    }

    public function test_en_arret_complet_il_est_refuse_journalise_puis_rejoue_une_seule_fois(): void
    {
        $this->fenetre('down');

        $this->waveWebhook('spy_txn_1', 150_000)->assertStatus(503)->assertJsonPath('code', 'maintenance.in_progress');

        $this->assertSame(PaymentStatus::Late, $this->echeance->fresh()->status);
        $ligne = IntegrationWebhookLog::query()->sole();
        $this->assertSame(
            [IntegrationWebhookLog::STATUS_FAILED, 503, 'maintenance.in_progress', 'spy_txn_1', null],
            [$ligne->status, $ligne->http_status, $ligne->error_code, $ligne->external_id, $ligne->matched_count],
        );
        $this->assertTrue($ligne->isReplayable());

        // Deux heures plus tard, la fenêtre est levée.
        $this->travel(2)->hours();
        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/webhook-logs/{$ligne->id}/replay")->assertOk()
            ->assertJsonPath('data.status', IntegrationWebhookLog::STATUS_PROCESSED)
            ->assertJsonPath('data.matched_count', 1);
        $soldee = $this->echeance->fresh();
        $this->assertSame(PaymentStatus::Paid, $soldee->status);

        // Le même appel, réessayé par Wave puis rejoué : rien de neuf.
        $this->app['auth']->forgetGuards();
        $this->waveWebhook('spy_txn_1', 150_000)->assertOk();
        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/webhook-logs/{$ligne->id}/replay")->assertStatus(422)->assertJsonPath('code', 'webhook_log.not_replayable');
        $this->assertCount(1, $this->echeance->fresh()->metadata['gateway_events']);
        $this->assertEquals($soldee->paid_at, $this->echeance->fresh()->paid_at);
    }

    /** L'ordre inverse : le nouvel essai du fournisseur solde d'abord, le rejeu de la ligne refusée ne solde pas deux fois. */
    public function test_le_rejeu_apres_le_nouvel_essai_du_fournisseur_ne_solde_pas_deux_fois(): void
    {
        $this->fenetre('down');
        $this->waveWebhook('spy_txn_1', 150_000)->assertStatus(503);
        $refusee = IntegrationWebhookLog::query()->sole();

        $this->travel(2)->hours();
        $this->waveWebhook('spy_txn_1', 150_000)->assertOk();
        $soldee = $this->echeance->fresh();
        $this->assertSame(PaymentStatus::Paid, $soldee->status);

        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/webhook-logs/{$refusee->id}/replay")->assertOk();
        $this->assertSame($soldee->metadata['gateway_events'], $this->echeance->fresh()->metadata['gateway_events']);
        $this->assertEquals($soldee->paid_at, $this->echeance->fresh()->paid_at);
    }

    public function test_une_signature_fausse_est_refusee_dans_les_deux_modes_et_ne_se_rejoue_pas(): void
    {
        foreach (['read_only', 'down'] as $mode) {
            $this->fenetre($mode);
            $vraie = $this->waveSecret;
            $this->waveSecret = 'faux';
            $this->waveWebhook('spy_txn_1', 150_000)->assertStatus(401);
            $this->waveSecret = $vraie;

            $ligne = IntegrationWebhookLog::query()->latest('id')->firstOrFail();
            $this->assertSame([IntegrationWebhookLog::STATUS_REJECTED, null], [$ligne->status, $ligne->getRawOriginal('body')], $mode);
            $this->assertFalse($ligne->isReplayable(), $mode);
        }
        $this->assertSame(PaymentStatus::Late, $this->echeance->fresh()->status);
    }

    /** Un canal sans signature (accusé SMS en `GET`), et un appel que rien ne journalise. */
    public function test_les_autres_canaux_suivent_la_meme_regle(): void
    {
        config(['sms.webhook_url_token' => 'jeton-3320', 'sms.webhook_url_tokens' => [], 'sms.webhook_allowed_ips' => []]);
        $tentative = NotificationDeliveryAttempt::query()->create([
            'app_notification_id' => AppNotification::factory()->create()->id, 'attempt' => 1, 'provider' => 'orange',
            'to' => '+221771111111', 'status' => SmsResult::STATUS_SENT, 'provider_message_id' => 'msg-3320', 'sent_at' => now(),
        ]);
        $accuse = fn () => $this->postJson('/api/webhooks/sms/orange/status/jeton-3320', ['deliveryInfoNotification' => [
            'deliveryInfo' => ['deliveryStatus' => 'DeliveredToTerminal', 'link' => 'https://api.orange.test/requests/msg-3320'],
        ]]);

        $this->fenetre('down');
        $accuse()->assertStatus(503);
        $this->assertSame(SmsResult::STATUS_SENT, $tentative->fresh()->status);
        $this->assertTrue(IntegrationWebhookLog::query()->sole()->isReplayable());
        // L'ancienne URL sans jeton n'a pas de journal : elle reste fermée.
        $this->postJson('/api/webhooks/payments/wave')->assertStatus(503);

        $this->fenetre('read_only');
        $accuse()->assertOk();
        $this->assertSame(SmsResult::STATUS_DELIVERED, $tentative->fresh()->status);
    }

    private function fenetre(string $mode): void
    {
        MaintenanceWindow::query()->delete();
        Cache::flush();
        MaintenanceWindow::create([
            'starts_at' => now()->subMinute(), 'ends_at' => now()->addHour(), 'mode' => $mode, 'severity' => 'warning',
            'messages' => ['fr' => 'Maintenance', 'en' => 'Maintenance'], 'banner_lead_minutes' => 30,
        ]);
    }
}
