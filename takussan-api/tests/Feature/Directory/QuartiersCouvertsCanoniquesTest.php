<?php

namespace Tests\Feature\Directory;

use App\Models\Agency;
use App\Models\GeoNeighborhood;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Geo\GeoNeighborhoodModeration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * TCK-3664 (P312.07) — les quartiers couverts d'un agent, sous leur forme canonique : la cible d'une fusion, une fois ; au
 * public, les seuls approuvés (ADR-0062 § 5). L'écran de profil lit la même forme, avec les propositions de l'agent, sans
 * quoi un ancien quartier bloquerait l'enregistrement de ses langues.
 */
class QuartiersCouvertsCanoniquesTest extends TestCase
{
    use RefreshDatabase;

    private User $agent;

    private AgentProfile $profil;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agent = User::factory()->create(['public_slug' => 'awa-diop', 'status' => 'active']);
        $this->profil = AgentProfile::factory()->create(['user_id' => $this->agent->id, 'agency_id' => Agency::factory()->create()->id]);
    }

    /** @param  list<GeoNeighborhood>  $quartiers */
    private function couvrir(array $quartiers): void
    {
        $this->profil->update(['neighborhood_ids' => array_map(fn (GeoNeighborhood $q) => $q->id, $quartiers)]);
    }

    public function test_la_fiche_montre_la_cible_une_fois_et_les_seuls_approuves(): void
    {
        $ville = GeoNeighborhood::factory()->create(['name' => 'Ngor'])->geo_city_id;
        [$pointE, $fann, $refuse] = array_map(
            fn (string $nom) => GeoNeighborhood::factory()->create(['name' => $nom, 'geo_city_id' => $ville]),
            ['Point E', 'Fann', 'Fass'],
        );
        $refuse->update(['status' => 'rejected']);
        $sienne = GeoNeighborhood::factory()->pending($this->agent)->create(['name' => 'Cité Neuve', 'geo_city_id' => $ville]);
        $this->couvrir([$pointE, $refuse, $sienne, $fann]);
        app(GeoNeighborhoodModeration::class)->fusionner($pointE, $fann, $this->agent);

        // L'annuaire ne liste qu'un agent qui a une annonce publique.
        Property::factory()->published()->create(['agency_id' => $this->profil->agency_id, 'user_id' => $this->agent->id, 'is_test' => false]);

        $attendu = [['id' => $fann->id, 'name' => 'Fann']];
        $this->assertSame($attendu, $this->getJson('/api/public/agents/awa-diop')->assertOk()->json('data.neighborhoods'));
        $annuaire = $this->getJson('/api/public/agents')->assertOk();
        $this->assertSame($attendu, $annuaire->json('data.0.neighborhoods'));
        $this->assertSame([$fann->id], $annuaire->json('data.0.neighborhood_ids'));

        // L'écran de profil : la cible, et sa propre proposition ; ni le refusé ni un doublon.
        Sanctum::actingAs($this->agent);
        $lus = $this->getJson('/api/me/profiles')->assertOk()->json('data.0.neighborhoods');
        $this->assertSame([['id' => $fann->id, 'name' => 'Fann'], ['id' => $sienne->id, 'name' => 'Cité Neuve']], $lus);

        // Ce qu'il lit se renvoie tel quel, avec les langues.
        $this->patchJson("/api/me/agent-profiles/{$this->profil->id}/directory", ['languages' => ['fr'], 'neighborhood_ids' => array_column($lus, 'id')])
            ->assertOk()->assertJsonPath('data.neighborhood_ids', [$fann->id, $sienne->id]);
    }

    public function test_l_ecriture_refuse_la_proposition_d_un_tiers_et_un_quartier_refuse(): void
    {
        $tiers = GeoNeighborhood::factory()->pending(User::factory()->create())->create();
        $refuse = GeoNeighborhood::factory()->rejected()->create();
        Sanctum::actingAs($this->agent);

        foreach ([$tiers, $refuse] as $quartier) {
            $this->patchJson("/api/me/agent-profiles/{$this->profil->id}/directory", ['neighborhood_ids' => [$quartier->id]])
                ->assertUnprocessable()->assertJsonValidationErrors('neighborhood_ids.0');
        }
        $this->assertNull($this->profil->refresh()->neighborhood_ids);
    }

    public function test_un_quartier_fusionne_s_enregistre_sous_sa_cible_une_seule_fois(): void
    {
        $fann = GeoNeighborhood::factory()->create(['name' => 'Fann']);
        $pointE = GeoNeighborhood::factory()->create(['name' => 'Point E', 'merged_into_id' => $fann->id]);
        Sanctum::actingAs($this->agent);

        $this->patchJson("/api/me/agent-profiles/{$this->profil->id}/directory", ['neighborhood_ids' => [$pointE->id, $fann->id]])
            ->assertOk()->assertJsonPath('data.neighborhood_ids', [$fann->id]);
        $this->assertSame([$fann->id], $this->profil->refresh()->neighborhood_ids);
    }
}
