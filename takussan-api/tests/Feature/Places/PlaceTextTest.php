<?php

namespace Tests\Feature\Places;

use App\Jobs\Places\NotifierLaPageDuLieu;
use App\Models\Enums\ReferentialStatus;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\PlaceText;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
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

    /**
     * TCK-3132 (P256.06) — une fusion dont la source portait un texte publié change deux pages : l'ancienne adresse
     * redirige, la cible reçoit le texte. Les deux chemins partent, même si la cible garde ses propres textes.
     */
    public function test_la_fusion_d_un_quartier_au_texte_publie_notifie_les_deux_chemins(): void
    {
        Queue::fake([NotifierLaPageDuLieu::class]);
        $this->actingAsRole('super_admin');
        [$source, $cible] = $this->sourceEtCible();
        PlaceText::factory()->forPlace($source)->published()->create(['locale' => 'fr']);
        PlaceText::factory()->forPlace($cible)->published()->create(['locale' => 'fr']);

        $this->postJson("/api/admin/geo/neighborhoods/{$source->id}/merge", ['into_id' => $cible->id])->assertOk();

        $this->assertEqualsCanonicalizing(['/places/dakar/mermos', '/places/dakar/mermoz'], $this->cheminsNotifies());
        Queue::assertPushed(NotifierLaPageDuLieu::class, fn (NotifierLaPageDuLieu $job) => $job->afterCommit === true);
    }

    /** Un brouillon n'a jamais été servi : la fusion ne change aucune page aux yeux d'un moteur. */
    public function test_la_fusion_d_un_quartier_sans_texte_publie_ne_notifie_rien(): void
    {
        Queue::fake([NotifierLaPageDuLieu::class]);
        $this->actingAsRole('super_admin');
        [$source, $cible] = $this->sourceEtCible();
        PlaceText::factory()->forPlace($source)->create(['locale' => 'fr']);
        PlaceText::factory()->forPlace($cible)->published()->create(['locale' => 'fr']);

        $this->postJson("/api/admin/geo/neighborhoods/{$source->id}/merge", ['into_id' => $cible->id])->assertOk();

        $this->assertSame([], $this->cheminsNotifies());
    }

    /** Une cible encore en attente n'a pas de page : son nom, proposé par un compte, ne part pas à un tiers. */
    public function test_la_fusion_vers_un_quartier_en_attente_ne_notifie_que_l_ancienne_adresse(): void
    {
        Queue::fake([NotifierLaPageDuLieu::class]);
        $this->actingAsRole('super_admin');
        [$source, $cible] = $this->sourceEtCible(['status' => ReferentialStatus::Pending]);
        PlaceText::factory()->forPlace($source)->published()->create(['locale' => 'fr']);

        $this->postJson("/api/admin/geo/neighborhoods/{$source->id}/merge", ['into_id' => $cible->id])->assertOk();

        $this->assertSame(['/places/dakar/mermos'], $this->cheminsNotifies());
    }

    /** @return array{0: GeoNeighborhood, 1: GeoNeighborhood} */
    private function sourceEtCible(array $cible = []): array
    {
        return [
            GeoNeighborhood::factory()->for($this->ville, 'city')->create(['name' => 'Mermos', 'slug' => 'mermos']),
            GeoNeighborhood::factory()->for($this->ville, 'city')->create(['name' => 'Mermoz', 'slug' => 'mermoz'] + $cible),
        ];
    }

    /** @return list<string> */
    private function cheminsNotifies(): array
    {
        return Queue::pushed(NotifierLaPageDuLieu::class)->map(fn (NotifierLaPageDuLieu $job) => $job->chemin)->values()->all();
    }
}
