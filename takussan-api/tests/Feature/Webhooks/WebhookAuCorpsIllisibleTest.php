<?php

namespace Tests\Feature\Webhooks;

use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\IntegrationWebhookLog;
use App\Models\User;
use App\Models\WhatsappContact;
use App\Services\Webhooks\WebhookReplayer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\LeaseDueFixture;
use Tests\TestCase;

/**
 * TCK-3649 (P301.02 ; ADR-0051, amendement du 2026-12-25) — un webhook authentifié, annoncé en JSON, dont le corps
 * ne se décode pas, n'est ni réparé ni traité : ligne `failed`, code `webhook.body_unreadable`, 500 pour que le
 * fournisseur renvoie. Laravel en fait une entrée vide, et il était acquitté 200 : le paiement et les messages
 * étaient perdus. Un recensement par route, plus ce que Wave et WhatsApp y perdaient.
 */
class WebhookAuCorpsIllisibleTest extends TestCase
{
    use LeaseDueFixture;
    use RefreshDatabase;

    private const SECRET = 'secret-3649';

    private const JETON = 'jeton-3649';

    protected function setUp(): void
    {
        parent::setUp();
        config([
            'whatsapp.webhook_url_token' => self::JETON,
            'whatsapp.webhook_app_secret' => self::SECRET,
            'radar_whatsapp.webhook_url_token' => self::JETON,
            'radar_whatsapp.webhook_app_secret' => self::SECRET,
            'lemon-squeezy.signing_secret' => self::SECRET,
            'sms.webhook_url_token' => self::JETON,
            'sms.webhook_url_tokens' => [],
            'sms.webhook_allowed_ips' => [],
        ]);
    }

    /** @return array<string, array{string, string|null}> le chemin (ou le fournisseur de paiement) et l'en-tête de signature */
    public static function routes(): array
    {
        return [
            'wave' => ['wave', 'Wave-Signature'],
            'orange money' => ['orange_money', 'X-OM-Signature'],
            'lemon squeezy, intégration' => ['lemon_squeezy', 'X-Signature'],
            'lemon squeezy, plateforme' => ['/lemon-squeezy/webhook', 'X-Signature'],
            'whatsapp, alias' => ['/api/webhooks/whatsapp/status/'.self::JETON, 'X-Hub-Signature-256'],
            'whatsapp, messagerie' => ['/api/webhooks/messagerie/whatsapp/'.self::JETON, 'X-Hub-Signature-256'],
            'whatsapp, radar' => ['/api/webhooks/whatsapp/radar/'.self::JETON, 'X-Hub-Signature-256'],
            'sms orange' => ['/api/webhooks/sms/orange/status/'.self::JETON, null],
            'sms mtarget' => ['/api/webhooks/sms/mtarget/status/'.self::JETON, null],
        ];
    }

    /** @return array<string, array{string, string}> Orange et Mtarget ne signent pas leurs accusés (D-49) */
    public static function routesSignees(): array
    {
        return array_filter(self::routes(), static fn (array $route): bool => $route[1] !== null);
    }

    #[DataProvider('routes')]
    public function test_le_corps_illisible_ferme_la_ligne_en_echec_et_rend_500(string $chemin, ?string $entete): void
    {
        $integration = null;
        if (! str_starts_with($chemin, '/')) {
            $integration = $this->integration($chemin);
            $chemin = "/api/webhooks/payments/{$chemin}/{$integration->webhook_token}";
        }

        $operateur = User::factory()->create();
        foreach (['{"nom":"Awa \ud83d"}', "{\"nom\":\"Aw\xE9\"}", '{"nom":'] as $corps) {
            IntegrationWebhookLog::query()->delete();
            $this->envoyer($chemin, $entete, $corps)->assertStatus(500);

            $ligne = IntegrationWebhookLog::query()->sole();
            $this->assertSame(
                [IntegrationWebhookLog::STATUS_FAILED, 500, 'webhook.body_unreadable', null],
                [$ligne->status, $ligne->http_status, $ligne->error_code, $ligne->matched_count],
            );
            $this->assertNotNull($ligne->authenticated_at);
            $this->assertNull($ligne->event_type, 'aucun événement ne se lit dans ce corps');
            if ($integration !== null) {
                $this->assertSame($integration->id, $ligne->integration_id);
            }

            // Rejoué, le corps gardé n'est pas plus lisible (celui du Radar n'est pas gardé, et la ligne
            // de la messagerie perd sa signature : `WebhookJournal::HEADER_WHITELIST` ne connaît pas ce canal).
            if ($ligne->isReplayable() && $ligne->channel !== 'messagerie') {
                $ligne = $this->app->make(WebhookReplayer::class)->replay($ligne, $operateur);
                $this->assertSame([IntegrationWebhookLog::STATUS_FAILED, 'webhook.body_unreadable', 1], [$ligne->status, $ligne->error_code, $ligne->attempts]);
            }
        }
    }

    /** La signature se juge d'abord : un corps illisible mal signé reste une ligne `rejected`. */
    #[DataProvider('routesSignees')]
    public function test_un_corps_illisible_mal_signe_reste_rejete(string $chemin, string $entete): void
    {
        if (! str_starts_with($chemin, '/')) {
            $chemin = "/api/webhooks/payments/{$chemin}/".$this->integration($chemin)->webhook_token;
        }

        $this->assertContains($this->envoyer($chemin, $entete, '{"nom":"Awa \ud83d"}', 'faux')->status(), [401, 403]);
        $this->assertSame(IntegrationWebhookLog::STATUS_REJECTED, IntegrationWebhookLog::query()->sole()->status);
    }

    public function test_le_paiement_wave_n_est_pas_acquitte_et_le_renvoi_sain_solde_l_echeance(): void
    {
        $bail = $this->leaseDue();
        $this->fakeWave();
        Sanctum::actingAs($bail['tenant']);
        $this->postJson("/api/lease-payments/{$bail['payment']->id}/initiate", ['provider' => 'wave'])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->waveSecret = self::SECRET;
        $integration = Integration::query()->where('provider', 'wave')->sole();
        $integration->update(['credentials' => ['api_key' => 'k', 'webhook_secret' => self::SECRET]]);

        $this->envoyer(
            "/api/webhooks/payments/wave/{$integration->webhook_token}",
            'Wave-Signature',
            '{"type":"checkout.session.completed","data":{"id":"spy_txn_1","amount":"150000","currency":"XOF","business_name":"Awa \ud83d"}}',
        )->assertStatus(500);
        $this->assertSame(PaymentStatus::Late, $bail['payment']->fresh()->status);

        $this->waveWebhook('spy_txn_1', 150_000)->assertOk();
        $this->assertSame(PaymentStatus::Paid, $bail['payment']->fresh()->status);
    }

    /** Un STOP dans un corps illisible n'est pas appliqué, et Meta l'apprend : il renverra. */
    public function test_un_stop_dans_un_corps_illisible_n_est_pas_acquitte(): void
    {
        $contact = WhatsappContact::query()->create(['phone' => '+221771112233', 'opt_in_status' => 'opted_in']);
        $corps = '{"entry":[{"changes":[{"field":"messages","value":{"contacts":[{"profile":{"name":"Awa \ud83d"},"wa_id":"221771112233"}],'
            .'"messages":[{"from":"221771112233","id":"wamid.1","type":"text","text":{"body":"STOP"}}]}}]}]}';

        $this->envoyer('/api/webhooks/whatsapp/status/'.self::JETON, 'X-Hub-Signature-256', $corps)->assertStatus(500);

        $this->assertSame('opted_in', $contact->fresh()->getRawOriginal('opt_in_status'));
    }

    private function integration(string $fournisseur): Integration
    {
        return Integration::factory()->create([
            'agency_id' => null,
            'provider' => $fournisseur,
            'is_active' => true,
            'credentials' => ['api_key' => 'k', 'webhook_secret' => self::SECRET, 'signing_secret' => self::SECRET],
        ]);
    }

    private function envoyer(string $chemin, ?string $entete, string $corps, string $secret = self::SECRET): TestResponse
    {
        $empreinte = hash_hmac('sha256', $corps, $secret);
        $signature = match ($entete) {
            'Wave-Signature' => 't=1,v1='.hash_hmac('sha256', '1.'.$corps, $secret),
            'X-Hub-Signature-256' => 'sha256='.$empreinte,
            default => $empreinte,
        };

        return $this->call('POST', $chemin, [], [], [], array_filter([
            'CONTENT_TYPE' => 'application/json',
            'HTTP_ACCEPT' => 'application/json',
            $entete === null ? 'HTTP_X_AUCUNE' : 'HTTP_'.strtoupper(str_replace('-', '_', $entete)) => $signature,
        ]), $corps);
    }
}
