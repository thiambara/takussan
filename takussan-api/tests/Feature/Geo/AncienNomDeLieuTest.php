<?php

namespace Tests\Feature\Geo;

use App\Models\Address;
use App\Models\Agency;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\GeoRegion;
use App\Models\Property;
use App\Models\User;
use App\Services\Geo\GeoAddressAttacher;
use App\Services\Geo\GeoNeighborhoodModeration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * TCK-3654 (P312.01, P312.08) — l'ancien nom d'un quartier ou d'une ville désigne toujours ce lieu, à la saisie d'un bien
 * comme au rattachement des adresses libres. Le nom courant l'emporte ; un ancien nom commun à plusieurs quartiers ne
 * désigne personne.
 */
class AncienNomDeLieuTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private GeoCity $dakar;

    private GeoNeighborhood $pointE;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        $region = GeoRegion::factory()->create(['code' => 'SN-DK', 'slug' => 'dakar', 'name' => 'Dakar']);
        $this->dakar = GeoCity::factory()->for($region, 'region')->create(['slug' => 'dakar', 'name' => 'Dakar']);
        $this->pointE = $this->quartier('Point E');
        $this->admin = User::factory()->create();
        $this->agency = Agency::factory()->create(['moderation_required' => false]);
        $this->actingAsRole('agent', ['agency_id' => $this->agency->id]);
    }

    /** @param  array<string, mixed>  $etat */
    private function quartier(string $nom, array $etat = []): GeoNeighborhood
    {
        return GeoNeighborhood::factory()->for($this->dakar, 'city')->create($etat + ['name' => $nom, 'slug' => str($nom)->slug()->value()]);
    }

    private function renommer(GeoNeighborhood $quartier, string $nom): void
    {
        app(GeoNeighborhoodModeration::class)->renommer($quartier, $nom, $this->admin);
    }

    /** @param  array<string, mixed>  $adresse */
    private function creer(array $adresse): Address
    {
        $id = $this->postJson('/api/properties', [
            'title' => 'Appartement F3', 'type' => 'apartment', 'contract_type' => 'rent', 'rent_period' => 'monthly',
            'price' => 300_000, 'agency_id' => $this->agency->id, 'address' => $adresse,
        ])->assertCreated()->json('data.id');

        return Property::query()->findOrFail($id)->address()->firstOrFail();
    }

    public function test_l_ancien_nom_designe_le_quartier_renomme(): void
    {
        $this->renommer($this->pointE, 'Cité des Arts');
        $avant = GeoNeighborhood::query()->count();

        $adresse = $this->creer(['geo_city_id' => $this->dakar->id, 'city' => 'Dakar', 'neighborhood' => 'point-e']);

        $this->assertSame($avant, GeoNeighborhood::query()->count());
        $this->assertSame($this->pointE->id, $adresse->geo_neighborhood_id);
        $this->assertSame('Cité des Arts', $adresse->neighborhood);
    }

    public function test_le_quartier_qui_porte_vraiment_ce_nom_l_emporte(): void
    {
        $this->renommer($this->pointE, 'Cité des Arts');
        $nouveau = $this->quartier('Point E', ['slug' => 'point-e-2']);

        $adresse = $this->creer(['geo_city_id' => $this->dakar->id, 'city' => 'Dakar', 'neighborhood' => 'Point E']);

        $this->assertSame($nouveau->id, $adresse->geo_neighborhood_id);
    }

    public function test_un_ancien_nom_commun_a_deux_quartiers_reste_une_proposition(): void
    {
        $this->pointE->update(['name' => 'Cité des Arts', 'former_names' => ['Point E']]);
        $this->quartier('Fann', ['former_names' => ['Point E']]);

        $adresse = $this->creer(['geo_city_id' => $this->dakar->id, 'city' => 'Dakar', 'neighborhood' => 'Point E']);

        $this->assertSame('pending', $adresse->geoNeighborhood?->status->value);
        $this->assertSame('Point E', $adresse->neighborhood);
    }

    public function test_l_ancien_nom_d_un_quartier_fusionne_mene_a_sa_cible(): void
    {
        $this->renommer($this->pointE, 'Cité des Arts');
        $fann = $this->quartier('Fann', ['former_names' => ['Point E']]);
        app(GeoNeighborhoodModeration::class)->fusionner($this->pointE->refresh(), $fann, $this->admin);

        $adresse = $this->creer(['geo_city_id' => $this->dakar->id, 'city' => 'Dakar', 'neighborhood' => 'Point E']);

        $this->assertSame($fann->id, $adresse->geo_neighborhood_id, 'la source et sa cible ne font qu’un quartier');
    }

    public function test_le_premier_nom_d_une_proposition_renommee_puis_refusee_ne_revient_pas(): void
    {
        $proposition = GeoNeighborhood::factory()->for($this->dakar, 'city')->pending($this->admin)->create(['name' => 'Cite X', 'slug' => 'cite-x']);
        $this->renommer($proposition, 'Cité X');
        app(GeoNeighborhoodModeration::class)->rejeter($proposition->refresh(), $this->admin);
        $avant = GeoNeighborhood::query()->count();

        $adresse = $this->creer(['geo_city_id' => $this->dakar->id, 'city' => 'Dakar', 'neighborhood' => 'Cite X']);

        $this->assertSame($avant, GeoNeighborhood::query()->count());
        $this->assertNull($adresse->geo_neighborhood_id);
        $this->assertSame('Cite X', $adresse->neighborhood);
    }

    public function test_le_rattachement_des_adresses_libres_lit_les_anciens_noms(): void
    {
        $adresse = Address::factory()->create(['city' => 'Rufisque', 'region' => null, 'country' => 'SN', 'neighborhood' => 'Ngor Plage']);
        DB::table('addresses')->where('id', $adresse->id)->update(['city' => 'Dakar']);
        $ngor = $this->quartier('Ngor', ['former_names' => ['Ngor Plage']]);

        app(GeoAddressAttacher::class)->rattacher();

        $this->assertSame($ngor->id, $adresse->refresh()->geo_neighborhood_id);
    }

    public function test_la_file_signale_le_quartier_dont_c_est_l_ancien_nom(): void
    {
        $this->pointE->update(['name' => 'Cité des Arts', 'former_names' => ['Point E', 'point-e']]);
        $double = GeoNeighborhood::factory()->for($this->dakar, 'city')->pending($this->admin)->create(['name' => 'Point É', 'slug' => 'point-e-2']);

        $this->actingAsRole('super_admin');
        $lignes = collect($this->getJson('/api/admin/geo/neighborhoods?filter[status]=pending')->assertOk()->json('data'))->keyBy('id');

        $this->assertSame([['id' => $this->pointE->id, 'name' => 'Cité des Arts']], $lignes[$double->id]['similar']);
    }

    /** P312.08 — la garde du renommage compare par la clé du résolveur. */
    public function test_renommer_vers_un_nom_deja_porte_au_tiret_pres_est_refuse(): void
    {
        $this->quartier('Grand Yoff');
        $this->actingAsRole('super_admin');

        $this->patchJson("/api/admin/geo/neighborhoods/{$this->pointE->id}", ['name' => 'grand-yoff'])
            ->assertStatus(409)->assertJsonPath('code', 'geo.name_taken');
        $this->assertSame('Point E', $this->pointE->refresh()->name);

        // Changer l'écriture de son propre nom reste permis.
        $this->patchJson("/api/admin/geo/neighborhoods/{$this->pointE->id}", ['name' => 'Point-E'])->assertOk();
    }

    /** P312.08 — l'ancien nom d'une ville la désigne encore, sauf si une autre le porte. */
    public function test_l_ancien_nom_d_une_ville_la_designe_encore(): void
    {
        $this->dakar->update(['name' => 'Dakar Ville', 'former_names' => ['Dakar']]);

        $adresse = $this->creer(['city' => 'DAKAR', 'neighborhood' => 'Point E']);

        $this->assertSame($this->dakar->id, $adresse->geo_city_id);
        $this->assertSame('Dakar Ville', $adresse->city);
        $this->assertSame($this->pointE->id, $adresse->geo_neighborhood_id);

        $autre = GeoCity::factory()->create(['slug' => 'dakar-2', 'name' => 'Dakar']);
        $this->assertSame($autre->id, $this->creer(['city' => 'Dakar'])->geo_city_id);
    }

    public function test_un_ancien_nom_commun_a_deux_villes_se_departage_par_la_region(): void
    {
        $this->dakar->update(['name' => 'Dakar Ville', 'former_names' => ['Ancienne']]);
        $matam = GeoRegion::factory()->create(['name' => 'Matam']);
        $autre = GeoCity::factory()->for($matam, 'region')->create(['name' => 'Ourossogui', 'former_names' => ['Ancienne']]);

        $this->assertSame($autre->id, $this->creer(['city' => 'Ancienne', 'region' => 'Matam'])->geo_city_id);
        $this->assertNull($this->creer(['city' => 'Ancienne'])->geo_city_id);
    }
}
