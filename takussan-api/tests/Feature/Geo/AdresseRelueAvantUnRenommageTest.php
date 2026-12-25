<?php

namespace Tests\Feature\Geo;

use App\Models\Address;
use App\Models\Agency;
use App\Models\Enums\PropertyStatus;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\GeoRegion;
use App\Models\Property;
use App\Models\User;
use App\Services\Geo\GeoNeighborhoodModeration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * TCK-3658 (P312.04) — une adresse relue avant un renommage puis renvoyée telle quelle ne change pas de lieu : l'identifiant
 * envoyé fait foi, même égal à celui de la base, et l'annonce d'une agence qui modère reste en ligne.
 */
class AdresseRelueAvantUnRenommageTest extends TestCase
{
    use RefreshDatabase;

    private GeoCity $dakar;

    private GeoNeighborhood $pointE;

    private User $agent;

    private Property $bien;

    /** @var array<string, mixed> l'adresse lue par l'écran, avant tout renommage */
    private array $relue;

    protected function setUp(): void
    {
        parent::setUp();
        $region = GeoRegion::factory()->create(['name' => 'Dakar']);
        $this->dakar = GeoCity::factory()->for($region, 'region')->create(['slug' => 'dakar', 'name' => 'Dakar']);
        $this->pointE = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'point-e', 'name' => 'Point E']);

        // En ligne AVANT que l'agence active sa modération : jamais passé par la file.
        $agency = Agency::factory()->create(['moderation_required' => false]);
        $this->agent = $this->actingAsRole('agent', ['agency_id' => $agency->id]);
        $this->bien = Property::factory()->published()->create(['agency_id' => $agency->id, 'user_id' => $this->agent->id, 'is_test' => false]);
        $this->bien->address()->create(['city' => 'Dakar', 'geo_city_id' => $this->dakar->id, 'geo_neighborhood_id' => $this->pointE->id, 'country' => 'SN']);
        $agency->update(['moderation_required' => true]);
        $this->assertSame(PropertyStatus::Available, $this->bien->refresh()->status, 'témoin');
        $this->relue = $this->adresse()->only(['city', 'region', 'neighborhood', 'geo_city_id', 'geo_neighborhood_id', 'country']);
    }

    private function adresse(): Address
    {
        return $this->bien->address()->firstOrFail();
    }

    private function renommer(string $nom): void
    {
        app(GeoNeighborhoodModeration::class)->renommer($this->pointE, $nom, User::factory()->create());
    }

    /** Un second quartier au premier nom : sans l'identifiant, le texte désignerait celui-là. */
    private function unAutrePointE(): GeoNeighborhood
    {
        return GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'point-e-2', 'name' => 'Point E']);
    }

    public function test_l_identifiant_renvoye_fait_foi_apres_un_renommage(): void
    {
        $this->renommer('Cité des Arts');
        $this->unAutrePointE();
        $avant = GeoNeighborhood::query()->count();

        $this->patchJson("/api/properties/{$this->bien->id}", ['address' => $this->relue])->assertOk();

        $this->assertSame($avant, GeoNeighborhood::query()->count());
        $this->assertSame($this->pointE->id, $this->adresse()->geo_neighborhood_id);
        $this->assertSame('Cité des Arts', $this->adresse()->neighborhood);
        $this->assertSame(PropertyStatus::Available, $this->bien->refresh()->status, 'l’annonce reste en ligne');
    }

    public function test_une_ville_renommee_garde_la_ville_et_le_quartier(): void
    {
        // Une autre ville porte l'ancien nom : sans l'identifiant, le texte la désignerait.
        $this->dakar->update(['name' => 'Dakar Ville']);
        GeoCity::factory()->create(['slug' => 'dakar-2', 'name' => 'Dakar']);
        DB::table('addresses')->where('id', $this->adresse()->id)->update(['city' => 'Dakar Ville']);

        $this->patchJson("/api/properties/{$this->bien->id}", ['address' => $this->relue])->assertOk();

        $this->assertSame($this->dakar->id, $this->adresse()->geo_city_id);
        $this->assertSame($this->pointE->id, $this->adresse()->geo_neighborhood_id);
        $this->assertSame('Dakar Ville', $this->adresse()->city);
        $this->assertSame(PropertyStatus::Available, $this->bien->refresh()->status);
    }

    public function test_le_quartier_renvoye_seul_garde_son_lieu_quand_la_ville_est_renommee(): void
    {
        $this->dakar->update(['name' => 'Dakar Ville']);
        DB::table('addresses')->where('id', $this->adresse()->id)->update(['city' => 'Dakar Ville']);

        $this->patchJson("/api/properties/{$this->bien->id}", ['address' => array_diff_key($this->relue, ['geo_city_id' => true])])->assertOk();

        $this->assertSame($this->dakar->id, $this->adresse()->geo_city_id);
        $this->assertSame($this->pointE->id, $this->adresse()->geo_neighborhood_id);
    }

    public function test_un_texte_retape_sans_identifiant_change_de_quartier_et_repasse_en_moderation(): void
    {
        $fann = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'fann', 'name' => 'Fann']);

        $this->patchJson("/api/properties/{$this->bien->id}", ['address' => ['neighborhood' => 'Fann']])->assertOk();

        $this->assertSame($fann->id, $this->adresse()->geo_neighborhood_id);
        $this->assertSame(PropertyStatus::PendingReview, $this->bien->refresh()->status);
    }

    /** L'identifiant fourni ne vaut que pour l'écriture qui le porte. */
    public function test_un_identifiant_fourni_ne_survit_pas_a_son_ecriture(): void
    {
        $adresse = $this->adresse();
        $adresse->update(['geo_neighborhood_id' => $this->pointE->id]);
        $fann = GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['slug' => 'fann', 'name' => 'Fann']);

        $adresse->update(['neighborhood' => 'Fann']);

        $this->assertSame($fann->id, $adresse->refresh()->geo_neighborhood_id);
    }
}
