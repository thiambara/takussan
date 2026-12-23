<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\Enums\PlatformProfileLevel;
use App\Services\Admin\HealthcheckService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3071 (audit 13, décision 2a) — la page Santé dit quel service ne va pas et DEPUIS QUAND : `since` par sonde
 * (seule source, `health:since:<sonde>`), `domain`, détail par file ; le message brut (`error`) au seul super_admin ;
 * la relance des sondes, super_admin seul, une fois toutes les 30 s.
 */
class SanteDesSondesTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    private const SONDES = [
        'db', 'cache', 'storage', 'media_storage', 'mail', 'sms', 'whatsapp', 'search',
        'queue', 'workers', 'scheduler', 'proxies', 'lemon_squeezy_webhook', 'radar_phone_key', 'ai_providers',
    ];

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('local');
        Storage::fake('public');
        config(['media-library.public_disk_name' => 'public', 'media-library.disk_name' => 'local']);
    }

    /**
     * AC1 — l'instant d'entrée dans le statut, gardé tant qu'il dure. Une régression qui écrirait `now()` à chaque
     * sonde rougit au deuxième temps ; le premier passage (rien de gardé) ne sait pas depuis quand : `null`.
     */
    public function test_depuis_est_l_instant_d_entree_dans_le_statut(): void
    {
        $service = app(HealthcheckService::class);

        $this->travelTo('2026-12-03 13:40:00');
        $this->assertNull($service->refresh()['sms']['since'], 'Premier passage : l\'instant d\'entrée est inconnu.');

        config(['sms.default_driver' => 'broken']);
        $this->travelTo('2026-12-03 13:50:00');
        $sms = $service->refresh()['sms'];
        $this->assertSame('failed', $sms['status']);
        $this->assertSame('2026-12-03T13:50:00+00:00', $sms['since']);

        $this->travelTo('2026-12-03 14:02:00');
        $this->assertSame('2026-12-03T13:50:00+00:00', $service->refresh()['sms']['since']);

        config(['sms.default_driver' => 'log']);
        $this->travelTo('2026-12-03 14:20:00');
        $sms = $service->refresh()['sms'];
        $this->assertSame('ok', $sms['status']);
        $this->assertSame('2026-12-03T14:20:00+00:00', $sms['since']);
    }

    /** Le « depuis » d'ensemble (accueil) : le plus ancien `since` des sondes en faute. */
    public function test_le_depuis_d_ensemble_est_le_plus_ancien_des_sondes_en_faute(): void
    {
        $this->assertSame('2026-12-03T13:50:00+00:00', HealthcheckService::since([
            'db' => ['status' => 'ok', 'since' => '2026-12-01T00:00:00+00:00'],
            'sms' => ['status' => 'degraded', 'since' => '2026-12-03T14:10:00+00:00'],
            'mail' => ['status' => 'failed', 'since' => '2026-12-03T13:50:00+00:00'],
            'search' => ['status' => 'failed', 'since' => null],
            'status' => 'failed',
        ]));
        $this->assertNull(HealthcheckService::since(['sms' => ['status' => 'degraded', 'since' => null], 'status' => 'degraded']));
    }

    /** AC8 — les 15 sondes, dans le même ordre ; chacune a un domaine (une sonde ajoutée sans domaine rougit). */
    public function test_quinze_sondes_dans_l_ordre_chacune_avec_son_domaine(): void
    {
        $snapshot = app(HealthcheckService::class)->snapshot();
        $sondes = array_values(array_diff(array_keys($snapshot), ['status', 'generated_at']));

        $this->assertSame(self::SONDES, $sondes);
        $this->assertEqualsCanonicalizing(self::SONDES, array_keys(HealthcheckService::DOMAINS));
        foreach ($sondes as $sonde) {
            $this->assertContains($snapshot[$sonde]['domain'], ['data', 'delivery', 'processing', 'configuration'], $sonde);
            $this->assertArrayHasKey('since', $snapshot[$sonde]);
            $this->assertArrayHasKey('reason', $snapshot[$sonde]);
        }
    }

    /** Le détail par file : une liste nommée, avec l'instant du plus ancien et du dernier battement. */
    public function test_le_detail_par_file_est_une_liste_nommee(): void
    {
        $this->travelTo('2026-12-03 14:00:00');
        DB::table('jobs')->insert([
            'queue' => 'notifications-urgent', 'payload' => '{}', 'attempts' => 0,
            'available_at' => now()->subMinutes(15)->getTimestamp(), 'created_at' => now()->subMinutes(15)->getTimestamp(),
        ]);

        $snapshot = app(HealthcheckService::class)->refresh();

        $this->assertSame([[
            'name' => 'notifications-urgent', 'status' => 'degraded', 'pending' => 1,
            'oldest_at' => '2026-12-03T13:45:00+00:00', 'oldest_pending_seconds' => 900,
        ]], $snapshot['queue']['queues']);
        $this->assertSame(900, $snapshot['queue']['oldest_pending_seconds']);
        $this->assertSame('default', $snapshot['workers']['queues'][0]['name']);
        $this->assertArrayHasKey('last_heartbeat_at', $snapshot['workers']['queues'][0]);
    }

    /**
     * AC2 — non-fuite : le message brut nomme un hôte interne. Le super_admin le lit ; viewer et support n'ont pas la
     * clé, et la chaîne n'apparaît nulle part. L'instantané en cache, lui, le garde (l'accueil et les alertes le lisent).
     */
    public function test_le_message_brut_n_est_rendu_qu_au_super_admin(): void
    {
        $brut = 'SQLSTATE[08006] host db-internal:5432 refused';
        Cache::put(HealthcheckService::SNAPSHOT_KEY, [
            'db' => ['status' => 'failed', 'error' => $brut, 'reason' => null, 'domain' => 'data', 'since' => null, 'checked_at' => '2026-12-03T14:00:00+00:00'],
            'status' => 'failed',
            'generated_at' => '2026-12-03T14:00:00+00:00',
        ], 60);

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->getJson('/api/admin/health')->assertOk()->assertJsonPath('data.db.error', $brut);

        foreach ([PlatformProfileLevel::Viewer, PlatformProfileLevel::Support] as $niveau) {
            $this->agirEnOperateur($niveau);
            $reponse = $this->getJson('/api/admin/health')->assertOk()
                ->assertJsonPath('data.db.status', 'failed')
                ->assertJsonMissingPath('data.db.error');
            $this->assertStringNotContainsString('db-internal', $reponse->getContent(), $niveau->value);
        }

        $this->assertSame($brut, Cache::get(HealthcheckService::SNAPSHOT_KEY)['db']['error']);
    }

    /** AC3 — relancer : super_admin, instantané neuf ; second appel dans les 30 s → 429 ; viewer → 403. */
    public function test_relancer_les_sondes(): void
    {
        $this->travelTo('2026-12-03 14:00:00');
        app(HealthcheckService::class)->snapshot();

        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        $this->postJson('/api/admin/health/refresh')->assertForbidden()->assertJsonPath('code', 'auth.super_admin_required');

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $this->travelTo('2026-12-03 14:00:20');
        $this->postJson('/api/admin/health/refresh')->assertOk()
            ->assertJsonPath('data.generated_at', '2026-12-03T14:00:20+00:00')
            ->assertJsonStructure(['data' => ['db' => ['status', 'domain', 'since'], 'status']]);
        $this->assertSame('2026-12-03T14:00:20+00:00', Cache::get(HealthcheckService::SNAPSHOT_KEY)['generated_at']);

        $this->travelTo('2026-12-03 14:00:40');
        $this->postJson('/api/admin/health/refresh')->assertStatus(429)
            ->assertJsonPath('code', 'health.refresh_throttled')
            ->assertJsonPath('retry_after', 10);

        $this->travelTo('2026-12-03 14:00:51');
        $this->postJson('/api/admin/health/refresh')->assertOk();
    }
}
