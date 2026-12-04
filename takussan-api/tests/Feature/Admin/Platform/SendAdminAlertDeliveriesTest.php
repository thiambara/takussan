<?php

namespace Tests\Feature\Admin\Platform;

use App\Jobs\SendAdminAlert;
use App\Models\Agency;
use App\Models\AlertDelivery;
use App\Models\AlertRule;
use App\Models\AlertTrigger;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;
use Throwable;

/**
 * TCK-3034 (ADR-0142 § 7) — `SendAdminAlert` livre chaque ligne d'envoi seule : une ligne partie ne repart jamais,
 * le job ne lève qu'après avoir tout tenté, et aucune URL de webhook ne sort (ni en base, ni au journal).
 */
class SendAdminAlertDeliveriesTest extends TestCase
{
    use RefreshDatabase;

    private const SLACK = 'https://hooks.slack.com/services/T/B/SLACKSECRET';

    private const DISCORD = 'https://discord.com/api/webhooks/123/SECRET';

    protected function setUp(): void
    {
        parent::setUp();
        config(['mail.default' => 'array']);
    }

    /** AC2 — Slack 404, l'e-mail part ; à la tentative suivante, aucun second e-mail, seul Slack est retenté. */
    public function test_une_ligne_partie_ne_repart_pas_a_la_tentative_suivante(): void
    {
        Http::fake(['hooks.slack.com/*' => Http::sequence()->push('no_service', 404)->push('ok')]);
        $regle = AlertRule::create([
            'event' => 'super_admin_agency_suspended',
            'channels_json' => ['email', 'slack'],
            'recipients_json' => ['emails' => ['ops@example.test'], 'webhooks' => [self::SLACK]],
            'is_active' => true,
        ]);
        $job = $this->declencher();

        $this->assertFalse($this->tenter($job), 'Le job lève pour être relancé.');

        $this->assertSame(AlertDelivery::STATUS_SENT, $this->ligne('email')->status);
        $this->assertNotNull($this->ligne('email')->sent_at);
        $this->assertSame(AlertDelivery::STATUS_FAILED, $this->ligne('slack')->status);
        $this->assertSame('http_404', $this->ligne('slack')->error_code);
        $this->assertSame(1, $this->courrielsEnvoyes());
        $this->assertNull($regle->refresh()->last_triggered_at, 'Le succès ne se date qu\'une fois tout livré.');

        $this->assertTrue($this->tenter($job));

        $this->assertSame(1, $this->courrielsEnvoyes(), 'Aucun second e-mail.');
        Http::assertSentCount(2);
        Http::assertSent(fn (Request $r) => $r->url() === self::SLACK);
        $this->assertSame(AlertDelivery::STATUS_SENT, $this->ligne('slack')->status);
        $this->assertSame(2, $this->ligne('slack')->attempts);
        $this->assertSame(1, $this->ligne('email')->attempts);
        $this->assertNotNull($regle->refresh()->last_triggered_at);
    }

    /** AC6 — l'URL d'un webhook n'est ni en base, ni dans le journal applicatif d'un envoi en échec. */
    public function test_l_url_du_webhook_ne_sort_ni_en_base_ni_au_journal(): void
    {
        Log::spy();
        Http::fake(['discord.com/*' => Http::failedConnection()]);
        AlertRule::create([
            'event' => 'super_admin_agency_suspended',
            'channels_json' => ['discord'],
            'recipients_json' => ['webhooks' => [self::DISCORD]],
            'is_active' => true,
        ]);
        $job = $this->declencher();

        $this->assertFalse($this->tenter($job, $exception));

        $ligne = $this->ligne('discord');
        $this->assertSame('discord.com', $ligne->recipient_label);
        $this->assertSame('connection_failed', $ligne->error_code);
        $this->assertStringNotContainsString('SECRET', json_encode(AlertDelivery::query()->get()->toArray()));
        $this->assertStringNotContainsString('SECRET', (string) $exception?->getMessage());
        Log::shouldHaveReceived('warning')->withArgs(function (string $message, array $context): bool {
            $this->assertStringNotContainsString('SECRET', $message.json_encode($context));

            return $context['recipient'] === 'discord.com';
        })->once();

        // Ni l'index, ni `summary`, ni l'index des règles hors du champ `recipients` (réservé au super-admin).
        $this->actingAsRole('super_admin');
        $this->assertStringNotContainsString('SECRET', $this->getJson('/api/admin/alert-triggers?include=deliveries')->assertOk()->getContent());
        $this->assertStringNotContainsString('SECRET', $this->getJson('/api/admin/alert-triggers/summary')->assertOk()->getContent());
        $regles = $this->getJson('/api/admin/alert-rules')->assertOk()->json();
        $this->assertSame(['at', 'channel', 'recipient_label', 'error_code'], array_keys($regles['data'][0]['last_failure']));
        $this->assertSame('discord.com', $regles['data'][0]['last_failure']['recipient_label']);
        $this->assertSame('connection_failed', $regles['data'][0]['last_failure']['error_code']);
        unset($regles['data'][0]['recipients']);
        $this->assertStringNotContainsString('SECRET', json_encode($regles));
    }

    private function declencher(): SendAdminAlert
    {
        Queue::fake();
        $agence = Agency::factory()->create();
        activity('Agency')->performedOn($agence)->event('super_admin_agency_suspended')->log('super_admin_agency_suspended');

        $jobs = Queue::pushed(SendAdminAlert::class);
        $this->assertCount(1, $jobs);
        $this->assertSame(AlertTrigger::query()->sole()->id, $jobs->first()->triggerId);

        return $jobs->first();
    }

    private function tenter(SendAdminAlert $job, ?Throwable &$exception = null): bool
    {
        try {
            $job->handle();

            return true;
        } catch (Throwable $e) {
            $exception = $e;

            return false;
        }
    }

    private function ligne(string $canal): AlertDelivery
    {
        return AlertDelivery::query()->where('channel', $canal)->sole();
    }

    private function courrielsEnvoyes(): int
    {
        return app('mail.manager')->mailer('array')->getSymfonyTransport()->messages()->count();
    }
}
