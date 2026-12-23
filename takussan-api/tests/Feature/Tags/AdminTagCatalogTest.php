<?php

namespace Tests\Feature\Tags;

use App\Models\Customer;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\ReferentialStatus;
use App\Models\Enums\TagType;
use App\Models\Property;
use App\Models\Tag;
use App\Models\User;
use App\Services\Tags\TagCatalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3056 (audit 11 § 4) — `GET /api/admin/tags`, la liste des équipements et des étiquettes CRM de la
 * console : le genre, l'usage, et ce que la console peut en faire. `mergeable` et `deletable` disent ce
 * que la fusion et la suppression feront réellement — éprouvé ici en les appelant.
 */
class AdminTagCatalogTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    private User $auteur;

    protected function setUp(): void
    {
        parent::setUp();
        app(TagCatalog::class)->synchroniser();
        $this->auteur = User::factory()->create();
    }

    private function tag(string $nom, TagType $type, ReferentialStatus $statut): Tag
    {
        return Tag::factory()->create(['name' => $nom, 'slug' => str($nom)->slug(), 'type' => $type, 'status' => $statut, 'created_by_id' => $this->auteur->id]);
    }

    /** @return array<string, array<string, mixed>> */
    private function lignes(string $requete = ''): array
    {
        return collect($this->getJson('/api/admin/tags?per_page=100'.$requete)->assertOk()->json('data'))->keyBy('name')->all();
    }

    /** AC3 — `mergeable` dit vrai : la fusion de chaque étiquette du jeu le confirme. */
    public function test_mergeable_concorde_avec_la_fusion_reelle(): void
    {
        $this->actingAsRole('super_admin');
        $this->tag('Clim', TagType::Amenity, ReferentialStatus::Pending);
        $this->tag('Barbecue', TagType::Amenity, ReferentialStatus::Approved);
        $this->tag('Sauna', TagType::Amenity, ReferentialStatus::Rejected);
        // Une étiquette CRM basculée en équipement : elle porte encore un client.
        $bascule = $this->tag('Ancien VIP', TagType::Amenity, ReferentialStatus::Approved);
        Customer::factory()->create()->tags()->attach($bascule->id);
        Property::factory()->create()->tags()->attach($bascule->id);
        $cible = Tag::query()->where('name', 'Piscine')->firstOrFail();

        $lignes = $this->lignes();
        $this->assertFalse($lignes['Climatisation']['mergeable']);
        $this->assertFalse($lignes['VIP']['mergeable']);
        $this->assertTrue($lignes['Clim']['mergeable']);
        $this->assertFalse($lignes['Ancien VIP']['mergeable']);

        foreach (['Climatisation', 'VIP', 'Clim', 'Barbecue', 'Sauna', 'Ancien VIP'] as $nom) {
            $tag = Tag::query()->where('name', $nom)->firstOrFail();
            $fusion = $this->postJson("/api/admin/tags/{$tag->id}/merge", ['into_id' => $cible->id]);
            $this->assertSame(
                $lignes[$nom]['mergeable'],
                $fusion->status() === 200,
                "« {$nom} » : mergeable = ".json_encode($lignes[$nom]['mergeable']).", la fusion rend {$fusion->status()}",
            );
        }
    }

    /** `deletable` dit vrai : la suppression de chaque étiquette du jeu le confirme (409 quand elle sert). */
    public function test_deletable_concorde_avec_la_suppression_reelle(): void
    {
        $this->actingAsRole('super_admin');
        $libre = $this->tag('Libre', TagType::Amenity, ReferentialStatus::Approved);
        $surUnBien = $this->tag('Sur un bien', TagType::Amenity, ReferentialStatus::Approved);
        Property::factory()->create()->tags()->attach($surUnBien->id);
        $surUnClient = $this->tag('Sur un client', TagType::Crm, ReferentialStatus::Approved);
        Customer::factory()->create()->tags()->attach($surUnClient->id);

        $lignes = $this->lignes();
        $this->assertTrue($lignes['Libre']['deletable']);
        $this->assertSame(1, $lignes['Sur un client']['clients_count']);
        $this->assertNull($lignes['Sur un bien']['clients_count']);

        foreach ([$libre, $surUnBien, $surUnClient] as $tag) {
            $suppression = $this->deleteJson("/api/admin/tags/{$tag->id}");
            $this->assertSame($lignes[$tag->name]['deletable'], $suppression->status() === 204, $tag->name);
            if (! $lignes[$tag->name]['deletable']) {
                $suppression->assertStatus(409)->assertJsonPath('usage', 1);
            }
        }
    }

    /** AC4 — les genres se partagent les étiquettes, sans recouvrement. */
    public function test_le_filtre_de_genre_separe_equipements_et_etiquettes_crm(): void
    {
        $this->actingAsRole('super_admin');
        $this->tag('Clim', TagType::Amenity, ReferentialStatus::Pending);
        $this->tag('Ancien type', TagType::Label, ReferentialStatus::Approved);

        $etiquettes = $this->lignes('&filter[kind]=label');
        $equipements = $this->lignes('&filter[kind]=amenity');

        $this->assertEqualsCanonicalizing([...TagCatalog::CRM, 'Ancien type'], array_keys($etiquettes));
        $this->assertSame([], array_intersect(array_keys($etiquettes), array_keys($equipements)));
        $this->assertArrayHasKey('Clim', $equipements);
        $this->assertCount(count(TagCatalog::EQUIPEMENTS) + 1, $equipements);
        $this->assertTrue($equipements['Climatisation']['in_catalog']);
        $this->assertFalse($equipements['Clim']['in_catalog']);
        $this->assertTrue($etiquettes['VIP']['in_catalog']);
    }

    /** Les filtres se composent : genre, statut et recherche (casse repliée par ICU). */
    public function test_recherche_et_statut_se_composent_avec_le_genre(): void
    {
        $this->actingAsRole('super_admin');
        $this->tag('Clim Split', TagType::Amenity, ReferentialStatus::Pending);
        $this->tag('Clim Réversible', TagType::Amenity, ReferentialStatus::Approved);

        $this->assertSame(['Clim Split'], array_keys($this->lignes('&filter[kind]=amenity&filter[status]=pending&filter[search]=CLIM')));
        $this->assertSame(['Clim Réversible', 'Clim Split', 'Climatisation'], array_keys($this->lignes('&filter[search]=clim')));
        $this->getJson('/api/admin/tags?filter[kind]=feature')->assertUnprocessable();
    }

    /** AC7. */
    public function test_support_et_viewer_sont_refuses(): void
    {
        foreach ([PlatformProfileLevel::Support, PlatformProfileLevel::Viewer] as $niveau) {
            $this->agirEnOperateur($niveau);
            $this->getJson('/api/admin/tags')->assertForbidden();
        }
    }
}
