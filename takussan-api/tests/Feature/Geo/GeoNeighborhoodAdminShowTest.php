<?php

namespace Tests\Feature\Geo;

use App\Models\Address;
use App\Models\Agency;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\PlaceText;
use App\Models\Property;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/** TCK-3056 (audit 11 § 5) — `GET /api/admin/geo/neighborhoods/{id}`, la fiche d'un quartier dans la console. */
class GeoNeighborhoodAdminShowTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    private GeoCity $dakar;

    private GeoNeighborhood $mermoz;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dakar = GeoCity::factory()->create(['slug' => 'dakar', 'name' => 'Dakar']);
        $this->mermoz = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['name' => 'Mermoz', 'slug' => 'mermoz']);
    }

    private function annonce(string $titre, int $jours, ?Agency $agence = null): Property
    {
        $bien = Property::factory()->create(['title' => $titre, ...($agence !== null ? ['agency_id' => $agence->id] : []), 'created_at' => now()->subDays($jours)]);
        Address::factory()->create([
            'addressable_type' => Property::class, 'addressable_id' => $bien->id,
            'geo_city_id' => $this->dakar->id, 'geo_neighborhood_id' => $this->mermoz->id,
            'city' => 'Dakar', 'neighborhood' => 'Mermoz',
        ]);

        return $bien;
    }

    /** AC6 — les 5 annonces les plus récentes au plus, et le chemin de la page publique. */
    public function test_la_fiche_rend_les_cinq_dernieres_annonces_et_le_chemin_public(): void
    {
        $this->actingAsRole('super_admin');
        $agence = Agency::factory()->create(['name' => 'Dakar Immo']);
        foreach (range(1, 7) as $n) {
            $this->annonce("Annonce {$n}", $n, $agence);
        }
        PlaceText::factory()->forPlace($this->mermoz)->published()->create(['locale' => 'fr']);

        $reponse = $this->getJson("/api/admin/geo/neighborhoods/{$this->mermoz->id}")->assertOk();

        $reponse->assertJsonPath('data.name', 'Mermoz')
            ->assertJsonPath('data.city.name', 'Dakar')
            ->assertJsonPath('data.properties_count', 7)
            ->assertJsonPath('data.photo.state', 'none')
            ->assertJsonPath('data.text', ['fr' => 'published', 'en' => 'none'])
            ->assertJsonPath('data.public_path', '/places/dakar/mermoz')
            ->assertJsonPath('data.latest_properties.0.agency.name', 'Dakar Immo');
        $this->assertSame(
            ['Annonce 1', 'Annonce 2', 'Annonce 3', 'Annonce 4', 'Annonce 5'],
            array_column($reponse->json('data.latest_properties'), 'title'),
        );
    }

    /** AC7. */
    public function test_support_et_viewer_sont_refuses(): void
    {
        foreach ([PlatformProfileLevel::Support, PlatformProfileLevel::Viewer] as $niveau) {
            $this->agirEnOperateur($niveau);
            $this->getJson("/api/admin/geo/neighborhoods/{$this->mermoz->id}")->assertForbidden();
        }
    }
}
