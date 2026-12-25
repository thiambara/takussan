<?php

namespace Tests\Feature\Geo;

use App\Models\Agency;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\Property;
use App\Models\User;
use App\Services\Geo\GeoNeighborhoodModeration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * TCK-3656 (P312.02, P312.03) — l'identifiant de quartier que l'API vient de rendre reste admis : la proposition d'un
 * collègue déjà portée par l'adresse, et un quartier fusionné depuis, jugé et enregistré comme sa cible. La proposition
 * d'un tiers reste refusée partout ailleurs.
 */
class QuartierDejaPorteOuFusionneTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private GeoCity $dakar;

    private User $collegue;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dakar = GeoCity::factory()->create(['slug' => 'dakar', 'name' => 'Dakar']);
        $this->agency = Agency::factory()->create(['moderation_required' => false]);
        $this->collegue = User::factory()->create();
        $this->actingAsRole('agency_admin', ['agency_id' => $this->agency->id]);
    }

    private function quartier(string $nom): GeoNeighborhood
    {
        return GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['name' => $nom, 'slug' => str($nom)->slug()->value()]);
    }

    private function proposition(User $auteur, string $nom = 'Cité Neuve'): GeoNeighborhood
    {
        return GeoNeighborhood::factory()->for($this->dakar, 'city')->pending($auteur)->create(['name' => $nom, 'slug' => str($nom)->slug()->value()]);
    }

    private function bienA(?GeoNeighborhood $quartier): Property
    {
        $bien = Property::factory()->create(['agency_id' => $this->agency->id, 'price' => 300_000]);
        $bien->address()->create(['city' => 'Dakar', 'geo_city_id' => $this->dakar->id, 'geo_neighborhood_id' => $quartier?->id, 'country' => 'SN']);

        return $bien;
    }

    private function fusionner(GeoNeighborhood $source, GeoNeighborhood $cible): void
    {
        app(GeoNeighborhoodModeration::class)->fusionner($source, $cible, $this->collegue);
    }

    /** @return array<string, mixed> l'adresse telle que le quartier la nomme, ville et identifiants compris */
    private function adresse(GeoNeighborhood $quartier): array
    {
        return ['city' => 'Dakar', 'geo_city_id' => $this->dakar->id, 'neighborhood' => $quartier->name, 'geo_neighborhood_id' => $quartier->id];
    }

    /** @param  array<string, mixed>  $adresse */
    private function creer(array $adresse): TestResponse
    {
        return $this->postJson('/api/properties', [
            'title' => 'Studio', 'type' => 'apartment', 'contract_type' => 'rent', 'rent_period' => 'monthly',
            'price' => 100_000, 'agency_id' => $this->agency->id, 'address' => $adresse,
        ]);
    }

    public function test_un_collegue_enregistre_un_bien_dont_le_quartier_est_la_proposition_d_un_autre(): void
    {
        $proposition = $this->proposition($this->collegue);
        $bien = $this->bienA($proposition);
        $lu = $this->getJson("/api/properties/{$bien->id}")->assertOk()->json('data.location.geo_neighborhood_id');
        $this->assertSame($proposition->id, $lu, 'l’API rend cet identifiant');

        $this->patchJson("/api/properties/{$bien->id}", ['price' => 350_000, 'address' => $this->adresse($proposition)])->assertOk();

        $this->assertEquals(350_000, $bien->refresh()->price);
        $this->assertSame($proposition->id, $bien->address->geo_neighborhood_id);
    }

    public function test_la_proposition_d_un_autre_reste_refusee_sur_un_bien_qui_ne_la_porte_pas(): void
    {
        $proposition = $this->proposition($this->collegue);
        $bien = $this->bienA($this->quartier('Fann'));

        $this->patchJson("/api/properties/{$bien->id}", ['address' => $this->adresse($proposition)])
            ->assertUnprocessable()->assertJsonValidationErrors('address.geo_neighborhood_id');
        $this->creer($this->adresse($proposition))
            ->assertUnprocessable()->assertJsonValidationErrors('address.geo_neighborhood_id');
    }

    public function test_un_quartier_fusionne_entre_l_ouverture_et_l_envoi_devient_sa_cible(): void
    {
        $pointE = $this->quartier('Point E');
        $fann = $this->quartier('Fann');
        $bien = $this->bienA($pointE);
        $relue = $this->adresse($pointE);
        $this->fusionner($pointE, $fann);

        $id = $this->creer($relue)->assertCreated()->json('data.id');
        $this->patchJson("/api/properties/{$bien->id}", ['price' => 350_000, 'address' => $relue])->assertOk();

        foreach ([Property::query()->findOrFail($id), $bien->refresh()] as $enregistre) {
            $this->assertSame($fann->id, $enregistre->address->geo_neighborhood_id);
            $this->assertSame('Fann', $enregistre->address->neighborhood);
        }
    }

    public function test_la_cible_d_une_fusion_se_juge_comme_un_quartier_designe(): void
    {
        $pointE = $this->quartier('Point E');
        $proposition = $this->proposition($this->collegue);
        $bien = $this->bienA($pointE);
        $relue = $this->adresse($pointE);
        $this->fusionner($pointE, $proposition);

        // L'adresse du bien porte désormais la cible : la même saisie y passe, ailleurs non.
        $this->patchJson("/api/properties/{$bien->id}", ['address' => $relue])->assertOk();
        $this->creer($relue)->assertUnprocessable()->assertJsonValidationErrors('address.geo_neighborhood_id');

        $thies = GeoCity::factory()->create(['slug' => 'thies', 'name' => 'Thiès']);
        $ancien = $this->quartier('Colobane');
        $this->fusionner($ancien, $this->quartier('Gueule Tapée'));
        $this->creer(['city' => 'Thiès', 'geo_city_id' => $thies->id, 'geo_neighborhood_id' => $ancien->id])
            ->assertUnprocessable()->assertJsonValidationErrors('address.geo_neighborhood_id');
    }

    public function test_une_proposition_refusee_reste_refusee_par_identifiant(): void
    {
        $proposition = $this->proposition(auth()->user());
        $bien = $this->bienA($proposition);
        $relue = $this->adresse($proposition);
        app(GeoNeighborhoodModeration::class)->rejeter($proposition, $this->collegue);

        $this->patchJson("/api/properties/{$bien->id}", ['address' => $relue])
            ->assertUnprocessable()->assertJsonValidationErrors('address.geo_neighborhood_id');
    }
}
