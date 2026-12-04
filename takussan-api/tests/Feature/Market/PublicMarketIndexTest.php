<?php

namespace Tests\Feature\Market;

use App\Models\Enums\ReferentialStatus;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\GeoRegion;
use App\Models\MarketIndexSnapshot;
use App\Models\Property;
use App\Services\Market\IndiceDesPrix;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * TCK-3031 (ADR-0141 § 3) — `GET /api/public/market-index`, `/history` et `.csv` : seules les cases
 * publiées sortent (ni chiffre ni taille d'échantillon d'une case sous le seuil), la dernière
 * période, les filtres, la licence CC BY 4.0 et l'attribution « Indice Takussan ».
 */
class PublicMarketIndexTest extends TestCase
{
    use RefreshDatabase;

    private GeoCity $dakar;

    private GeoNeighborhood $mermoz;

    protected function setUp(): void
    {
        parent::setUp();
        $region = GeoRegion::factory()->create(['slug' => 'dakar', 'name' => 'Dakar', 'code' => 'SN-DK']);
        $this->dakar = GeoCity::factory()->for($region, 'region')->create(['slug' => 'dakar', 'name' => 'Dakar']);
        $this->mermoz = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'mermoz', 'name' => 'Mermoz']);
    }

    /** Les trois corps publics, concaténés. */
    private function corps(string $place = 'dakar/mermoz'): string
    {
        return $this->getJson('/api/public/market-index')->assertOk()->getContent()
            .$this->getJson('/api/public/market-index?place='.$place)->assertOk()->getContent()
            .$this->getJson('/api/public/market-index/history?place='.$place)->assertOk()->getContent()
            .$this->get('/api/public/market-index.csv')->assertOk()->getContent();
    }

    /**
     * AC2 — 9 annonces : la case est ÉCRITE non publiée, et rien d'elle ne sort — ni le chiffre, ni
     * la taille d'échantillon, ni la ligne du CSV. Par le vrai calcul, puis la vraie API.
     */
    public function test_ac2_neuf_annonces_case_ecrite_non_publiee_et_absente_de_l_api_et_du_csv(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-10-10 12:00:00'));
        foreach ([231_700, 232_700, 233_700, 234_700, 235_700, 236_700, 237_700, 238_700, 239_700] as $prix) {
            $bien = Property::factory()->published()->create([
                'type' => 'apartment', 'contract_type' => 'rent', 'rent_period' => 'monthly', 'bedrooms' => 2,
                'price' => $prix, 'currency' => 'XOF', 'is_test' => false,
            ]);
            $bien->address()->create(['geo_city_id' => $this->dakar->id, 'geo_neighborhood_id' => $this->mermoz->id, 'city' => 'Dakar', 'country' => 'SN']);
        }
        $this->travelTo(CarbonImmutable::parse('2026-11-01 03:00:00'));
        $this->artisan('market-index:snapshot')->assertSuccessful();

        $ecrites = MarketIndexSnapshot::query()->where('place_type', 'geo_neighborhood')->where('bedrooms', 2)->get();
        $this->assertCount(1, $ecrites);
        $this->assertSame([9, false, '235700.00'], [$ecrites[0]->sample_size, $ecrites[0]->is_published, $ecrites[0]->median]);

        $corps = $this->corps();
        $this->assertStringNotContainsString('235700', $corps);
        $this->assertStringNotContainsString('sample_size":9', $corps);
        $this->assertStringNotContainsString('mermoz', $corps);
        $this->assertSame([], $this->getJson('/api/public/market-index')->json('data'));
        $this->assertNull($this->getJson('/api/public/market-index')->json('meta.period'));

        $csv = $this->get('/api/public/market-index.csv')->getContent();
        $this->assertCount(4, array_filter(explode("\n", $csv)), 'le CSV ne porte que son en-tête');
    }

    public function test_une_case_publiee_sort_avec_sa_version_et_la_licence(): void
    {
        MarketIndexSnapshot::factory()->forPlace($this->mermoz)->published()->create([
            'period' => '2026-10-01', 'bedrooms' => 2, 'median' => 250000, 'q1' => 225000, 'q3' => 275000, 'sample_size' => 11,
        ]);

        $this->getJson('/api/public/market-index?place=dakar/mermoz&contract=rent&type=apartment')
            ->assertOk()
            ->assertJsonPath('meta.period', '2026-10')
            ->assertJsonPath('meta.license.name', 'CC BY 4.0')
            ->assertJsonPath('meta.license.attribution', 'Indice Takussan')
            ->assertJsonPath('data.0.method_version', IndiceDesPrix::METHOD_VERSION)
            ->assertJsonPath('data.0.place.slug', 'mermoz')
            ->assertJsonPath('data.0.place.city.slug', 'dakar')
            ->assertJsonPath('data.0.bedrooms', 2)
            ->assertJsonPath('data.0.median', 250000)
            ->assertJsonPath('data.0.sample_size', 11);

        $csv = $this->get('/api/public/market-index.csv');
        $csv->assertOk()->assertHeader('Content-Type', 'text/csv; charset=UTF-8');
        $lignes = explode("\n", trim($csv->getContent()));
        $this->assertStringContainsString('Indice Takussan', $lignes[0]);
        $this->assertStringContainsString('CC BY 4.0', $lignes[1]);
        $this->assertStringContainsString('« Indice Takussan »', $lignes[1]);
        $this->assertSame('2026-10,1,neighborhood,dakar,mermoz,Mermoz,rent,apartment,2,monthly_rent,XOF,250000,225000,275000,11', $lignes[4]);
    }

    public function test_la_derniere_periode_et_les_filtres(): void
    {
        $f = MarketIndexSnapshot::factory()->forPlace($this->mermoz)->published();
        $f->create(['period' => '2026-09-01', 'median' => 240000]);
        $f->create(['period' => '2026-10-01', 'median' => 250000]);
        $f->create(['period' => '2026-10-01', 'contract' => 'sale', 'type_group' => 'land', 'metric' => 'price_per_sqm', 'median' => 90000]);
        // Une période plus récente sans case publiée ne devient pas « la dernière ».
        MarketIndexSnapshot::factory()->forPlace($this->mermoz)->create(['period' => '2026-11-01']);

        $this->getJson('/api/public/market-index')->assertOk()->assertJsonPath('meta.period', '2026-10')->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.first_period', '2026-09');
        $this->getJson('/api/public/market-index?contract=sale')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.type_group', 'land');
        $this->getJson('/api/public/market-index?type=apartment')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.median', 250000);

        $this->getJson('/api/public/market-index/history?place=dakar/mermoz&contract=rent')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.points.0.period', '2026-09')
            ->assertJsonPath('data.0.points.1.period', '2026-10')
            ->assertJsonCount(2, 'data.0.points');
    }

    /** La dernière période est celle de l'indice : un lieu sans case ce mois-ci ne ressert pas son mois précédent. */
    public function test_la_derniere_periode_se_prend_avant_les_filtres(): void
    {
        $fann = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'fann', 'name' => 'Fann']);
        MarketIndexSnapshot::factory()->forPlace($this->mermoz)->published()->create(['period' => '2026-09-01', 'median' => 240000]);
        MarketIndexSnapshot::factory()->forPlace($fann)->published()->create(['period' => '2026-10-01', 'median' => 260000]);

        $this->getJson('/api/public/market-index?place=dakar/mermoz')
            ->assertOk()
            ->assertJsonPath('meta.period', '2026-10')
            ->assertJsonCount(0, 'data');
        $this->getJson('/api/public/market-index/history?place=dakar/mermoz')->assertOk()->assertJsonPath('data.0.points.0.median', 240000);
    }

    public function test_un_quartier_sans_page_ne_sort_pas_et_un_lieu_inconnu_rend_404(): void
    {
        $attente = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'en-attente', 'name' => 'En Attente', 'status' => ReferentialStatus::Pending]);
        $fusionne = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'fusionne', 'name' => 'Fusionne', 'merged_into_id' => $this->mermoz->id]);
        MarketIndexSnapshot::factory()->forPlace($attente)->published()->create(['median' => 123456]);
        MarketIndexSnapshot::factory()->forPlace($fusionne)->published()->create(['median' => 654321]);
        MarketIndexSnapshot::factory()->forPlace($this->dakar)->published()->create(['median' => 250000]);

        $corps = $this->corps('dakar');
        $this->assertStringNotContainsString('123456', $corps);
        $this->assertStringNotContainsString('en-attente', $corps);
        $this->assertStringNotContainsString('654321', $corps);
        $this->assertStringNotContainsString('fusionne', $corps);
        $this->assertStringContainsString('250000', $corps);

        $this->getJson('/api/public/market-index?place=nulle-part')->assertNotFound()->assertHeader('Cache-Control', 'no-cache, private'); // un 404 ne se met pas en cache
        $this->getJson('/api/public/market-index/history?place=dakar/en-attente')->assertNotFound();
        $this->getJson('/api/public/market-index/history')->assertUnprocessable();
        $this->getJson('/api/public/market-index?contract=short-stay')->assertUnprocessable();
    }
}
