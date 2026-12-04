<?php

namespace Tests\Feature\Radar;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\RadarListingStage;
use App\Models\RadarAdvertiser;
use App\Models\RadarCrawlRun;
use App\Models\RadarListing;
use App\Models\RadarTarget;
use App\Services\Radar\Targets\RadarTargetCriteria;
use App\Support\RadarPhone;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Tests\Feature\Radar\Observatory\ConstruitLeMarche;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3064 (AC1, AC4, AC6, AC7) — la liste des annonces du Radar : la recherche (titre, quartier lu, numéro écrit comme on
 * veut), les filtres par cible et par passage, l'annonceur sur la ligne avec son volume. Numéros fictifs en `+221 74 …`,
 * sauf celui de l'AC1.
 */
class RadarListingSearchTest extends TestCase
{
    use ConstruitLeMarche, OperateursPlateforme, RefreshDatabase;

    private int $lignes = 0;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
    }

    private function annonceur(string $phone, string $nom = 'Annonceur fictif'): RadarAdvertiser
    {
        return RadarAdvertiser::query()->create(['phone' => $phone, 'phone_hmac' => RadarPhone::hmac($phone), 'display_name' => $nom]);
    }

    /** @param  array<string, mixed>  $lecture */
    private function annonce(array $lecture = [], array $surcharge = []): RadarListing
    {
        return RadarListing::factory()->extracted($lecture)->create($surcharge);
    }

    /** @return list<int> */
    private function ids(string $query): array
    {
        return array_column($this->getJson('/api/admin/radar/listings?fields[radar_listings]=id&per_page=100&sort=created_at&'.$query)
            ->assertOk()->json('data'), 'id');
    }

    public function test_la_recherche_lit_le_quartier_le_titre_avec_repli_non_ascii_et_le_numero(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $ouakam = $this->annonce(['neighborhood' => ['value' => 'Ouakam'], 'title' => ['value' => 'Duplex à louer']]);
        $elegant = $this->annonce(['title' => ['value' => 'Appartement élégant aux Almadies']]);
        $annonceur = $this->annonceur('+221775989475');
        $parAnnonceur = $this->annonce([], ['radar_advertiser_id' => $annonceur->id]);
        $parNumeroRetenu = $this->annonce(['phones' => ['+221775989475']]);
        $autre = $this->annonce(['phones' => ['+221740000009']]);

        $this->assertSame([$ouakam->id], $this->ids('filter[search]=ouakam'));
        $this->assertSame([$elegant->id], $this->ids('filter[search]='.rawurlencode('ÉLÉGANT')));
        $this->assertSame([$parAnnonceur->id, $parNumeroRetenu->id], $this->ids('filter[search]='.rawurlencode('77 598 94 75')));
        $this->assertSame([$parAnnonceur->id, $parNumeroRetenu->id], $this->ids('filter[search]=%2B221775989475'));
        // `%` et `_` se lisent au pied de la lettre ; une recherche vide ne filtre rien.
        $this->assertSame([], $this->ids('filter[search]=%25'));
        $this->assertCount(5, $this->ids('filter[search]='));
        $this->assertNotContains($autre->id, $this->ids('filter[search]=775989475'));
    }

    /** TCK-3066 — le doublon se cherche par le numéro de l'annonce : « 1039 », « n° 1039 », sans rien d'autre. */
    public function test_la_recherche_lit_le_numero_de_l_annonce(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $visee = $this->annonce(['title' => ['value' => 'Villa à Ngor']]);
        $this->annonce(['title' => ['value' => 'Studio à Yoff']]);

        $this->assertSame([$visee->id], $this->ids('filter[search]='.$visee->id));
        $this->assertSame([$visee->id], $this->ids('filter[search]='.rawurlencode("n° {$visee->id}")));
        $this->assertSame([], $this->ids('filter[search]='.rawurlencode("{$visee->id} bis")));
    }

    /** Non-fuite : une annonce purgée n'a plus de numéro, et ne se retrouve pas par celui de son annonceur. */
    public function test_une_annonce_purgee_ne_se_retrouve_pas_par_le_numero(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $annonceur = $this->annonceur('+221770000001');
        $vivante = $this->annonce([], ['radar_advertiser_id' => $annonceur->id]);
        $this->annonce([], ['radar_advertiser_id' => $annonceur->id])
            ->forceFill(['stage' => RadarListingStage::Purged, 'extracted' => null, 'raw_text' => null])->save();

        $this->assertSame([$vivante->id], $this->ids('filter[search]='.rawurlencode('77 000 00 01')));
    }

    public function test_les_filtres_par_cible_et_par_passage(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        // Une cible que les annonces de la fabrique (location) ne remplissent pas : les liens sont posés à la main.
        $criteres = RadarTargetCriteria::normalize(['contract' => 'sale']);
        $cible = RadarTarget::query()->create(['name' => 'Cible', 'origin' => 'operator', 'status' => 'active', 'criteria' => $criteres, 'criteria_signature' => RadarTargetCriteria::signature($criteres)]);
        $passage = $this->passage('2026-12-01 08:00:00', surcharge: ['listings_created' => 2]);
        $autrePassage = $this->passage('2026-12-02 08:00:00', surcharge: ['listings_created' => 1]);

        $a = $this->annonce([], ['discovered_by_run_id' => $passage->id]);
        $b = $this->annonce([], ['discovered_by_run_id' => $passage->id]);
        $c = $this->annonce([], ['discovered_by_run_id' => $autrePassage->id]);
        DB::table('radar_listing_target')->insert([
            ['radar_listing_id' => $a->id, 'radar_target_id' => $cible->id, 'matched_at' => now()],
            ['radar_listing_id' => $c->id, 'radar_target_id' => $cible->id, 'matched_at' => now()],
        ]);

        $this->assertSame([$a->id, $c->id], $this->ids("filter[target_id]={$cible->id}"));
        $neufs = $this->ids("filter[discovered_by_run_id]={$passage->id}");
        $this->assertSame([$a->id, $b->id], $neufs);
        $this->assertCount(RadarCrawlRun::query()->findOrFail($passage->id)->listings_created, $neufs, 'Les annonces neuves d\'un passage : son `new`.');
        $this->assertSame([$a->id], $this->ids("filter[target_id]={$cible->id}&filter[discovered_by_run_id]={$passage->id}"));
        // Un identifiant mal formé est refusé, comme tout filtre d'identifiant.
        $this->getJson('/api/admin/radar/listings?filter[target_id]=abc')->assertStatus(400);
        $this->getJson('/api/admin/radar/listings?filter[discovered_by_run_id]=abc')->assertStatus(400);
        // La plus ancienne d'abord : l'ordre de « suivante ».
        $this->assertSame([$a->id, $b->id, $c->id], $this->ids(''));
    }

    public function test_l_annonceur_sur_la_ligne_rend_son_volume_en_requetes_constantes(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $url = '/api/admin/radar/listings?include=advertiser&per_page=50'
            .'&fields[radar_listings]=id,radar_advertiser_id&fields[radar_advertisers]=id,display_name';

        $semer = function (int $n): void {
            for ($i = 0; $i < $n; $i++) {
                $annonceur = $this->annonceur(sprintf('+2217400%05d', random_int(0, 99999)), "Annonceur {$i}");
                $this->annonce([], ['radar_advertiser_id' => $annonceur->id]);
            }
        };
        $compter = function () use ($url): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $rendu = $this->getJson($url)->assertOk()->json('data');
            $n = count(DB::getQueryLog());
            $this->assertNotNull($rendu[0]['advertiser']['listings_count'] ?? null);
            $this->lignes = count($rendu);
            DB::disableQueryLog();

            return $n;
        };

        $semer(2);
        $peu = $compter();
        $semer(23);
        $this->assertSame($peu, $compter(), '25 annonces avec leur annonceur : autant de requêtes que 2.');
        $this->assertSame(25, $this->lignes);

        $annonceur = $this->annonceur('+221740000077', 'Awa');
        $ligne = $this->annonce([], ['radar_advertiser_id' => $annonceur->id]);
        $this->annonce([], ['radar_advertiser_id' => $annonceur->id]);
        // Ni un doublon ni une annonce purgée ne comptent (le volume du classement).
        $this->annonce([], ['radar_advertiser_id' => $annonceur->id, 'stage' => RadarListingStage::Purged]);
        $this->annonce([], ['radar_advertiser_id' => $annonceur->id, 'duplicate_of_listing_id' => $ligne->id, 'stage' => RadarListingStage::Duplicate]);

        $data = collect($this->getJson($url.'&filter[advertiser_id]='.$annonceur->id)->assertOk()->json('data'))->keyBy('id');
        $this->assertSame(['id' => $annonceur->id, 'display_name' => 'Awa', 'listings_count' => 2], array_intersect_key(
            $data[$ligne->id]['advertiser'], array_flip(['id', 'display_name', 'listings_count'])
        ));
        // Sans `include=advertiser`, rien de plus.
        $this->assertArrayNotHasKey('advertiser', $this->getJson('/api/admin/radar/listings?fields[radar_listings]=id')->json('data.0'));
    }

    /** AC6 — `viewer` : 403 sur chaque lecture touchée ou neuve. */
    public function test_le_viewer_est_refuse_partout(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::Viewer);
        foreach ([
            '/api/admin/radar/listings?filter[search]=ouakam',
            '/api/admin/radar/listings?filter[source_gone]=1',
            '/api/admin/radar/targets?include=funnel',
            '/api/admin/radar/crawl/summary?days=7',
            '/api/admin/radar/crawl/sources?include=yield',
            '/api/admin/radar/dashboard',
            '/api/admin/radar/observatory?fields[radar_observatory]=summary',
        ] as $url) {
            $this->getJson($url)->assertForbidden();
        }
    }
}
