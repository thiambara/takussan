<?php

namespace Tests\Feature\Referentials;

use App\Models\Address;
use App\Models\Agency;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\ReferentialStatus;
use App\Models\Enums\TagType;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\Property;
use App\Models\Tag;
use App\Models\User;
use App\Services\Referentials\ReferentialProposals;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3056 (ADR-0142) — la file UNIQUE des propositions des Référentiels : équipements et quartiers en
 * attente, la plus ancienne d'abord, une pagination sur l'union, les annonces qui les ont saisies.
 */
class ReferentialProposalsTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    private GeoCity $dakar;

    private User $auteur;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dakar = GeoCity::factory()->create(['slug' => 'dakar', 'name' => 'Dakar']);
        $this->auteur = User::factory()->create();
    }

    private function equipement(string $nom, int $jours): Tag
    {
        return Tag::factory()->create([
            'name' => $nom, 'slug' => str($nom)->slug(), 'type' => TagType::Amenity,
            'status' => ReferentialStatus::Pending, 'created_by_id' => $this->auteur->id,
            'created_at' => now()->subDays($jours),
        ]);
    }

    private function quartier(string $nom, int $jours): GeoNeighborhood
    {
        return GeoNeighborhood::factory()->for($this->dakar, 'city')->pending($this->auteur)
            ->create(['name' => $nom, 'slug' => str($nom)->slug(), 'created_at' => now()->subDays($jours)]);
    }

    /** AC1 — l'union, dans l'ordre de l'ancienneté, comptée. */
    public function test_la_file_unit_les_deux_genres_la_plus_ancienne_d_abord(): void
    {
        $this->actingAsRole('super_admin');
        $this->equipement('Clim', 5);
        $this->equipement('Jacuzzi', 2);
        $this->equipement('Hammam', 9);
        $this->quartier('Cité Récente', 1);
        $this->quartier('Cité Ancienne', 12);
        // Ni un approuvé, ni un refusé, ni un fusionné, ni une étiquette CRM en attente.
        Tag::factory()->create(['name' => 'Piscine', 'type' => TagType::Amenity, 'status' => ReferentialStatus::Approved]);
        Tag::factory()->create(['name' => 'Refusé', 'type' => TagType::Amenity, 'status' => ReferentialStatus::Rejected]);
        Tag::factory()->create(['name' => 'VIP2', 'type' => TagType::Crm, 'status' => ReferentialStatus::Pending]);
        GeoNeighborhood::factory()->for($this->dakar, 'city')->create(['name' => 'Mermoz', 'slug' => 'mermoz']);

        $reponse = $this->getJson('/api/admin/referentials/proposals')->assertOk();

        $this->assertSame(
            ['Cité Ancienne', 'Hammam', 'Clim', 'Jacuzzi', 'Cité Récente'],
            array_column($reponse->json('data'), 'name'),
        );
        $this->assertSame(['neighborhood', 'amenity', 'amenity', 'amenity', 'neighborhood'], array_column($reponse->json('data'), 'kind'));
        $reponse->assertJsonPath('meta.counts', ['amenity' => 3, 'neighborhood' => 2, 'total' => 5])
            ->assertJsonPath('meta.total', 5)
            ->assertJsonPath('data.0.city', ['id' => $this->dakar->id, 'name' => 'Dakar'])
            ->assertJsonPath('data.0.proposed_by.id', $this->auteur->id)
            ->assertJsonPath('data.1.city', null)
            ->assertJsonPath('data.1.location', null);

        // Le filtre restreint la liste, jamais le compte de la pastille.
        $this->getJson('/api/admin/referentials/proposals?filter[kind]=neighborhood')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.name', 'Cité Ancienne')
            ->assertJsonPath('meta.total', 2)
            ->assertJsonPath('meta.counts.total', 5);

        $this->assertSame(['amenity' => 3, 'neighborhood' => 2, 'total' => 5], app(ReferentialProposals::class)->compter());
    }

    /** TCK-3676 (P314.06) — « Refusées » : les refus, le plus récent d'abord ; la pastille garde le compte des attentes. */
    public function test_le_filtre_des_refusees_rend_les_refus_le_plus_recent_d_abord(): void
    {
        $this->actingAsRole('super_admin');
        $this->equipement('Clim', 5);
        $puits = $this->equipement('Puits', 1);
        $cite = $this->quartier('Cité X', 9);
        $fusionne = $this->quartier('Cité Y', 9);
        $puits->forceFill(['status' => ReferentialStatus::Rejected, 'updated_at' => now()->subDays(1)])->save();
        $cite->forceFill(['status' => ReferentialStatus::Rejected, 'updated_at' => now()])->save();
        $fusionne->forceFill(['status' => ReferentialStatus::Rejected, 'merged_into_id' => $cite->id])->save();

        $refusees = $this->getJson('/api/admin/referentials/proposals?filter[status]=rejected')->assertOk();

        $this->assertSame(['Cité X', 'Puits'], array_column($refusees->json('data'), 'name'));
        $refusees->assertJsonPath('meta.total', 2)->assertJsonPath('meta.counts', ['amenity' => 1, 'neighborhood' => 0, 'total' => 1]);
        $this->getJson('/api/admin/referentials/proposals?filter[status]=rejected&filter[kind]=amenity')->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/admin/referentials/proposals?filter[status]=approved')->assertUnprocessable();
    }

    /** AC1 — une pagination sur l'union : la page 2 commence à la 21ᵉ plus ancienne, tous genres mêlés. */
    public function test_la_page_deux_commence_a_la_vingt_et_unieme_plus_ancienne_de_l_union(): void
    {
        $this->actingAsRole('super_admin');
        for ($i = 1; $i <= 25; $i++) {
            // Les genres alternent : deux pages juxtaposées ne rendraient pas cet ordre.
            $i % 2 === 0 ? $this->equipement("Équipement {$i}", 100 - $i) : $this->quartier("Quartier {$i}", 100 - $i);
        }

        $page2 = $this->getJson('/api/admin/referentials/proposals?page=2')->assertOk();

        $page2->assertJsonCount(5, 'data')
            ->assertJsonPath('data.0.name', 'Quartier 21')
            ->assertJsonPath('data.1.name', 'Équipement 22')
            ->assertJsonPath('meta.per_page', 20)
            ->assertJsonPath('meta.last_page', 2)
            ->assertJsonPath('meta.counts.total', 25);
    }

    /** AC2 — l'annonce qui l'a saisie (titre, référence, agence) ; la position d'un quartier pour la carte. */
    public function test_une_proposition_rend_l_annonce_qui_l_a_saisie_et_un_quartier_sa_position(): void
    {
        $this->actingAsRole('super_admin');
        $agence = Agency::factory()->create(['name' => 'Dakar Immo']);
        $studio = Property::factory()->create(['title' => 'Studio Mermoz', 'reference_number' => 'TK-STUDIO-1', 'agency_id' => $agence->id]);
        $clim = $this->equipement('Clim', 3);
        $studio->tags()->attach($clim->id, ['attached_by_id' => $this->auteur->id]);

        $cite = $this->quartier('Cité Keur Gorgui Bis', 4);
        Address::factory()->create([
            'addressable_type' => Property::class, 'addressable_id' => $studio->id,
            'geo_city_id' => $this->dakar->id, 'geo_neighborhood_id' => $cite->id,
            'city' => 'Dakar', 'neighborhood' => $cite->name, 'latitude' => 14.7123456, 'longitude' => -17.4654321,
        ]);

        $reponse = $this->getJson('/api/admin/referentials/proposals')->assertOk();
        $parNom = collect($reponse->json('data'))->keyBy('name');

        $source = ['property_id' => $studio->id, 'title' => 'Studio Mermoz', 'reference' => 'TK-STUDIO-1', 'agency' => ['id' => $agence->id, 'name' => 'Dakar Immo']];
        $this->assertSame([$source], $parNom['Clim']['sources']);
        $this->assertSame(1, $parNom['Clim']['properties_count']);
        $this->assertSame([$source], $parNom['Cité Keur Gorgui Bis']['sources']);
        $this->assertSame(1, $parNom['Cité Keur Gorgui Bis']['properties_count']);
        $this->assertSame(['lat' => 14.7123456, 'lng' => -17.4654321], $parNom['Cité Keur Gorgui Bis']['location']);
    }

    public function test_au_plus_trois_sources_par_proposition_celles_de_l_auteur_d_abord(): void
    {
        $this->actingAsRole('super_admin');
        $clim = $this->equipement('Clim', 3);
        $autre = User::factory()->create();
        foreach (range(1, 4) as $n) {
            Property::factory()->create(['title' => "Tiers {$n}"])->tags()->attach($clim->id, ['attached_by_id' => $autre->id]);
        }
        Property::factory()->create(['title' => 'Celle de l’auteur'])->tags()->attach($clim->id, ['attached_by_id' => $this->auteur->id]);

        $sources = $this->getJson('/api/admin/referentials/proposals')->assertOk()->json('data.0.sources');

        $this->assertCount(3, $sources);
        $this->assertSame('Celle de l’auteur', $sources[0]['title']);
    }

    /** « Proche de : … » — un équipement approuvé de même clé sans accents. */
    public function test_un_equipement_propose_rend_ses_proches_approuves(): void
    {
        $this->actingAsRole('super_admin');
        $approuve = Tag::factory()->create(['name' => 'Télévision', 'type' => TagType::Amenity, 'status' => ReferentialStatus::Approved]);
        $this->equipement('television', 1);

        $this->getJson('/api/admin/referentials/proposals')->assertOk()
            ->assertJsonPath('data.0.similar', [['id' => $approuve->id, 'name' => 'Télévision']]);
    }

    public function test_un_genre_inconnu_est_refuse(): void
    {
        $this->actingAsRole('super_admin');

        $this->getJson('/api/admin/referentials/proposals?filter[kind]=crm')->assertUnprocessable();
    }

    /** AC7 — `support` et `viewer` n'entrent pas. */
    public function test_support_et_viewer_sont_refuses(): void
    {
        foreach ([PlatformProfileLevel::Support, PlatformProfileLevel::Viewer] as $niveau) {
            $this->agirEnOperateur($niveau);
            $this->getJson('/api/admin/referentials/proposals')->assertForbidden();
        }
    }
}
