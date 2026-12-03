<?php

namespace Tests\Feature\Radar;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\RadarCrawlScope;
use App\Models\Enums\RadarCrawlStatus;
use App\Models\Enums\RadarListingStage;
use App\Models\Enums\RadarSourceSite;
use App\Models\RadarCrawlRun;
use App\Models\RadarCrawlSource;
use App\Models\RadarListing;
use App\Models\RadarTarget;
use App\Services\Radar\Targets\RadarTargetCriteria;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\Feature\Radar\Observatory\ConstruitLeMarche;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3064 (AC4, AC5) — ce que la collecte rapporte : `GET crawl/summary?days=` (les passages mis en file dans la période,
 * sommés, au total et par site) et, sous `include=yield` de `GET crawl/sources`, le dernier passage, les annonces neuves sur
 * 7 jours et les cibles actives qui lisent chaque site.
 */
class RadarCrawlSummaryTest extends TestCase
{
    use ConstruitLeMarche, OperateursPlateforme, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
        $this->travelTo('2026-12-03 12:00:00');
        $this->freezeSecond();
    }

    /** @param  array<string, mixed>  $comptes */
    private function passageLe(string $quand, array $comptes, RadarSourceSite $site = RadarSourceSite::ExpatDakar): RadarCrawlRun
    {
        $run = $this->passage($quand, surcharge: $comptes, site: $site);
        $run->forceFill(['created_at' => $quand])->save();

        return $run;
    }

    /** @param  array<string, mixed>  $criteres */
    private function cible(array $criteres, string $statut = 'active'): RadarTarget
    {
        $normalises = RadarTargetCriteria::normalize($criteres);

        return RadarTarget::query()->create(['name' => 'Cible', 'origin' => 'operator', 'status' => $statut, 'criteria' => $normalises, 'criteria_signature' => RadarTargetCriteria::signature($normalises)]);
    }

    public function test_la_synthese_somme_les_passages_de_la_periode(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $comptes = fn (int $n) => ['pages_read' => $n, 'cards_seen' => 10 * $n, 'listings_created' => $n, 'listings_known' => 2 * $n, 'cards_skipped' => 3 * $n];
        $reussi = $this->passageLe('2026-12-01 08:00:00', $comptes(2));
        $this->passageLe('2026-12-02 08:00:00', $comptes(1) + ['status' => RadarCrawlStatus::Failed, 'stop_reason' => 'radar.fetch.failed'], RadarSourceSite::Coinafrique);
        $horsPeriode = $this->passageLe('2026-11-20 08:00:00', $comptes(5));
        RadarListing::factory()->create(['discovered_by_run_id' => $reussi->id, 'stage' => RadarListingStage::Published]);
        RadarListing::factory()->create(['discovered_by_run_id' => $reussi->id, 'stage' => RadarListingStage::Extracted]);
        RadarListing::factory()->create(['discovered_by_run_id' => $horsPeriode->id, 'stage' => RadarListingStage::Published]);

        $data = $this->getJson('/api/admin/radar/crawl/summary?days=7')->assertOk()->json('data');

        $this->assertSame(7, $data['days']);
        $this->assertSame('2026-11-26T12:00:00+00:00', $data['since']);
        $this->assertSame(
            ['runs' => 2, 'runs_failed' => 1, 'pages' => 3, 'cards' => 30, 'new' => 3, 'known' => 6, 'out_of_scope' => 9, 'published_from_new' => 1],
            array_intersect_key($data, array_flip(['runs', 'runs_failed', 'pages', 'cards', 'new', 'known', 'out_of_scope', 'published_from_new'])),
        );
        $sites = collect($data['sites'])->keyBy('site');
        $this->assertSame(['site' => 'expat_dakar', 'runs' => 1, 'runs_failed' => 0, 'pages' => 2, 'cards' => 20, 'new' => 2, 'known' => 4, 'out_of_scope' => 6, 'published_from_new' => 1], $sites['expat_dakar']);
        $this->assertSame(1, $sites['coinafrique']['runs_failed']);

        // La période défaut est 7 jours ; elle s'élargit jusqu'à 30, pas au-delà.
        $this->getJson('/api/admin/radar/crawl/summary')->assertJsonPath('data.runs', 2);
        $this->getJson('/api/admin/radar/crawl/summary?days=30')->assertJsonPath('data.runs', 3)->assertJsonPath('data.published_from_new', 2);
        foreach (['0', '31', 'abc'] as $mauvais) {
            $this->getJson("/api/admin/radar/crawl/summary?days={$mauvais}")->assertUnprocessable();
        }
    }

    public function test_chaque_site_dit_son_dernier_passage_ses_neuves_et_ses_lecteurs(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $this->passageLe('2026-11-20 08:00:00', ['listings_created' => 9]);
        $dernier = $this->passageLe('2026-12-02 08:00:00', ['listings_created' => 4, 'status' => RadarCrawlStatus::Failed, 'stop_reason' => 'radar.fetch.failed']);
        RadarCrawlSource::query()->where('site', 'coinafrique')->delete();
        RadarCrawlSource::query()->firstOrCreate(['site' => 'coinafrique'], ['enabled' => true, 'frequency_minutes' => 360, 'max_pages' => 5, 'scope' => RadarCrawlScope::Targeted]);

        // Une cible active sans critère de site lit tous les sites ; une cible active d'Expat-Dakar, ce seul site ; une cible
        // en pause, aucun.
        $this->cible(['contract' => 'rent']);
        $this->cible(['contract' => 'sale', 'sites' => ['expat_dakar']]);
        $this->cible(['contract' => 'rent', 'bedrooms_min' => 2, 'sites' => ['coinafrique']], 'paused');

        $sources = collect($this->getJson('/api/admin/radar/crawl/sources?include=yield&fields[radar_crawl_sources]=id,site')->assertOk()->json('data'))->keyBy('site');

        $this->assertSame(['id' => $dernier->id, 'started_at' => '2026-12-02T08:00:00+00:00', 'status' => 'failed', 'stop_reason' => 'radar.fetch.failed'], $sources['expat_dakar']['last_run']);
        $this->assertSame(4, $sources['expat_dakar']['new_last_7_days']);
        $this->assertSame(2, $sources['expat_dakar']['active_targets_reading']);
        $this->assertNull($sources['coinafrique']['last_run']);
        $this->assertSame(0, $sources['coinafrique']['new_last_7_days']);
        $this->assertSame(1, $sources['coinafrique']['active_targets_reading'], 'Seule la cible sans critère de site lit Coinafrique.');

        // Sans `include=yield`, rien de plus (sparse fieldsets).
        $this->assertArrayNotHasKey('last_run', $this->getJson('/api/admin/radar/crawl/sources?fields[radar_crawl_sources]=id,site')->json('data.0'));
    }

    /** AC5 — un site en portée ciblée qu'aucune cible active ne lit : zéro. */
    public function test_un_site_cible_sans_lecteur_rend_zero(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $this->cible(['contract' => 'sale', 'sites' => ['expat_dakar']]);
        $this->cible(['contract' => 'rent'], 'paused');

        $sources = collect($this->getJson('/api/admin/radar/crawl/sources?include=yield')->assertOk()->json('data'))->keyBy('site');

        $this->assertSame(0, $sources['coinafrique']['active_targets_reading']);
        $this->assertSame(1, $sources['expat_dakar']['active_targets_reading']);
    }
}
