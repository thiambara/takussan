<?php

namespace Tests\Feature\Places;

use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\PlaceText;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use LogicException;
use Tests\TestCase;

/**
 * TCK-3026 (ADR-0141 § 5) — le texte d'un lieu : publié ⇒ relu, à deux étages (modèle et base),
 * et la fusion de quartiers qui le déplace vers une cible qui n'en a pas dans sa langue.
 */
class PlaceTextTest extends TestCase
{
    use RefreshDatabase;

    private GeoCity $ville;

    protected function setUp(): void
    {
        parent::setUp();
        $this->ville = GeoCity::factory()->create(['slug' => 'dakar', 'name' => 'Dakar']);
    }

    /** AC3 — le modèle refuse un texte publié sans relecteur, à la création comme à la mise à jour. */
    public function test_ac3_un_texte_publie_sans_relecteur_ne_peut_pas_s_ecrire(): void
    {
        $q = GeoNeighborhood::factory()->for($this->ville, 'city')->create();

        try {
            PlaceText::factory()->forPlace($q)->create(['published_at' => now(), 'reviewed_at' => now()]);
            $this->fail('Un texte publié sans relecteur a été écrit.');
        } catch (LogicException $e) {
            $this->assertSame('place_text.publication_requires_reviewer', $e->getMessage());
        }
        $this->assertSame(0, PlaceText::query()->count());

        $brouillon = PlaceText::factory()->forPlace($q)->create();
        $this->expectException(LogicException::class);
        $brouillon->update(['published_at' => now(), 'reviewed_at' => now()]);
    }

    /** AC3 (base) — une écriture qui contourne le modèle ne publie pas non plus un texte non relu. */
    public function test_ac3_la_base_refuse_un_texte_publie_sans_relecture(): void
    {
        $this->expectException(QueryException::class);
        $this->expectExceptionMessage('place_texts_published_reviewed_check');

        DB::table('place_texts')->insert([
            'place_type' => PlaceText::TYPE_CITY,
            'place_id' => $this->ville->id,
            'locale' => 'fr',
            'intro' => 'Intro',
            'body' => 'Corps',
            'author_name' => 'Rédaction Takussan',
            'published_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /** Un texte relu se publie, et `place` se résout par l'alias propre au modèle. */
    public function test_un_texte_relu_se_publie_et_resout_son_lieu(): void
    {
        $texte = PlaceText::factory()->forPlace($this->ville)->published(User::factory()->create())->create();

        $this->assertSame('geo_city', $texte->refresh()->place_type);
        $this->assertTrue($texte->place->is($this->ville));
        $this->assertNotNull($texte->published_at);
    }

    /**
     * Fusion — chaque langue de la source passe à la cible qui ne l'a pas ; celle que la cible a
     * déjà reste sur la source (fusionnée, sans page).
     */
    public function test_la_fusion_deplace_les_textes_vers_une_cible_qui_n_en_a_pas(): void
    {
        $this->actingAsRole('super_admin');
        $source = GeoNeighborhood::factory()->for($this->ville, 'city')->create(['name' => 'Mermos', 'slug' => 'mermos']);
        $cible = GeoNeighborhood::factory()->for($this->ville, 'city')->create(['name' => 'Mermoz', 'slug' => 'mermoz']);
        $frSource = PlaceText::factory()->forPlace($source)->published()->create(['locale' => 'fr']);
        $enSource = PlaceText::factory()->forPlace($source)->published()->create(['locale' => 'en']);
        $frCible = PlaceText::factory()->forPlace($cible)->published()->create(['locale' => 'fr']);

        $this->postJson("/api/admin/geo/neighborhoods/{$source->id}/merge", ['into_id' => $cible->id])->assertOk();

        $this->assertSame($cible->id, (int) $enSource->refresh()->place_id);
        $this->assertSame($source->id, (int) $frSource->refresh()->place_id);
        $this->assertSame($cible->id, (int) $frCible->refresh()->place_id);
        $this->getJson('/api/public/places/dakar/mermos', ['Accept-Language' => 'en'])->assertOk()
            ->assertJsonPath('data.id', $cible->id)
            ->assertJsonPath('data.text.locale', 'en');
    }
}
