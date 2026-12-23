<?php

namespace Tests\Feature\Geo;

use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\PlaceText;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\TestCase;

/**
 * TCK-3056 (audit 11 § 5) — la liste des quartiers de la console dit ce qui manque à leur page publique :
 * la photo (`none|uploaded|commons`) et les textes FR/EN (`none|draft|published`), filtrables
 * (`filter[photo]=none`, `filter[text]=none`) et résumés pour la ville entière (`meta.summary`).
 */
class GeoNeighborhoodAdminIndexTest extends TestCase
{
    use RefreshDatabase;

    private GeoCity $dakar;

    protected function setUp(): void
    {
        parent::setUp();
        $this->dakar = GeoCity::factory()->create(['slug' => 'dakar', 'name' => 'Dakar']);
        $this->actingAsRole('super_admin');
    }

    private function quartier(string $nom, ?GeoCity $ville = null): GeoNeighborhood
    {
        $ville ??= $this->dakar;

        return GeoNeighborhood::factory()->for($ville, 'city')->create(['name' => $nom, 'slug' => str($nom)->slug().'-'.$ville->id]);
    }

    private function avecPhoto(GeoNeighborhood $q, string $source): void
    {
        $q->addMedia(UploadedFile::fake()->image('p.jpg', 400, 400))
            ->withCustomProperties(['source' => $source])
            ->toMediaCollection('cover');
    }

    /** @return array<string, array<string, mixed>> */
    private function lignes(string $requete): array
    {
        return collect($this->getJson('/api/admin/geo/neighborhoods?per_page=100'.$requete)->assertOk()->json('data'))->keyBy('name')->all();
    }

    public function test_chaque_ligne_dit_l_etat_de_sa_photo_et_de_ses_textes(): void
    {
        $mermoz = $this->quartier('Mermoz');
        $this->avecPhoto($mermoz, 'upload');
        PlaceText::factory()->forPlace($mermoz)->published()->create(['locale' => 'fr']);
        PlaceText::factory()->forPlace($mermoz)->create(['locale' => 'en']);
        $fann = $this->quartier('Fann');
        $this->avecPhoto($fann, 'wikimedia');
        $this->quartier('Ouakam');

        $lignes = $this->lignes('');

        $this->assertSame('uploaded', $lignes['Mermoz']['photo']);
        $this->assertSame(['fr' => 'published', 'en' => 'draft'], $lignes['Mermoz']['text']);
        $this->assertSame('commons', $lignes['Fann']['photo']);
        $this->assertSame('none', $lignes['Ouakam']['photo']);
        $this->assertSame(['fr' => 'none', 'en' => 'none'], $lignes['Ouakam']['text']);
        // L'existant ne bouge pas.
        $this->assertSame('upload', $lignes['Mermoz']['cover']['source']);
    }

    /** AC5 — `filter[text]=none` exclut un quartier à texte FR publié ; le résumé compte la ville entière. */
    public function test_filtre_sans_texte_et_resume_de_la_ville_entiere(): void
    {
        $mermoz = $this->quartier('Mermoz');
        PlaceText::factory()->forPlace($mermoz)->published()->create(['locale' => 'fr']);
        $brouillon = $this->quartier('Fann');
        PlaceText::factory()->forPlace($brouillon)->create(['locale' => 'fr']);
        // Un texte anglais seul ne fait pas un quartier « avec texte » : la langue servie à défaut est le français.
        $anglais = $this->quartier('Point E');
        PlaceText::factory()->forPlace($anglais)->published()->create(['locale' => 'en']);
        $this->avecPhoto($anglais, 'upload');
        foreach (['Ouakam', 'Yoff', 'Ngor'] as $nom) {
            $this->quartier($nom);
        }
        $this->quartier('Plateau', GeoCity::factory()->create(['slug' => 'thies', 'name' => 'Thiès']));

        $sansTexte = $this->lignes("&filter[geo_city_id]={$this->dakar->id}&filter[text]=none");
        $this->assertEqualsCanonicalizing(['Point E', 'Ouakam', 'Yoff', 'Ngor'], array_keys($sansTexte));

        // Le résumé ignore la page, la recherche et les filtres d'état : la ville entière.
        $this->getJson("/api/admin/geo/neighborhoods?per_page=1&filter[geo_city_id]={$this->dakar->id}&filter[text]=none&filter[search]=Yoff")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('meta.summary', ['neighborhoods' => 6, 'without_text' => 4, 'without_photo' => 5]);

        $sansPhoto = $this->lignes("&filter[geo_city_id]={$this->dakar->id}&filter[photo]=none&filter[text]=none");
        $this->assertEqualsCanonicalizing(['Ouakam', 'Yoff', 'Ngor'], array_keys($sansPhoto));
    }

    /** Les filtres neufs s'ajoutent aux filtres déclarés, ils ne les remplacent pas. */
    public function test_les_filtres_existants_restent_admis(): void
    {
        $this->quartier('Mermoz');

        $this->getJson('/api/admin/geo/neighborhoods?filter[status]=approved&filter[text]=none&sort=name')->assertOk()->assertJsonPath('data.0.name', 'Mermoz');
        $this->getJson('/api/admin/geo/neighborhoods?filter[inconnu]=1')->assertStatus(400);
    }
}
