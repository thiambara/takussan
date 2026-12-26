<?php

namespace Tests\Feature\Api;

use App\Models\Enums\TagType;
use App\Models\Property;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PropertyTagsTest extends TestCase
{
    use RefreshDatabase;

    public function test_owner_can_sync_amenity_tags(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $tagA = Tag::factory()->create(['type' => TagType::Amenity]);
        $tagB = Tag::factory()->create(['type' => TagType::Amenity]);

        Sanctum::actingAs($owner);

        $this->postJson("/api/properties/{$property->id}/tags", [
            'tag_ids' => [$tagA->id, $tagB->id],
        ])->assertOk()
            ->assertJsonCount(2, 'data');

        $this->assertCount(2, $property->refresh()->tags);
    }

    public function test_sync_replaces_existing_tags(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $existing = Tag::factory()->create(['type' => TagType::Amenity]);
        $property->tags()->attach($existing);

        $newTag = Tag::factory()->create(['type' => TagType::Amenity]);

        Sanctum::actingAs($owner);

        $this->postJson("/api/properties/{$property->id}/tags", [
            'tag_ids' => [$newTag->id],
        ])->assertOk();

        $ids = $property->refresh()->tags->pluck('id')->all();
        $this->assertSame([$newTag->id], $ids);
    }

    public function test_sync_rejects_non_amenity_tag(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $featureTag = Tag::factory()->create(['type' => TagType::Feature]);

        Sanctum::actingAs($owner);

        $this->postJson("/api/properties/{$property->id}/tags", [
            'tag_ids' => [$featureTag->id],
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['tag_ids.0']);

        $this->assertCount(0, $property->refresh()->tags);
    }

    public function test_owner_can_detach_single_tag(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $tagA = Tag::factory()->create(['type' => TagType::Amenity]);
        $tagB = Tag::factory()->create(['type' => TagType::Amenity]);
        $property->tags()->attach([$tagA->id, $tagB->id]);

        Sanctum::actingAs($owner);

        $this->deleteJson("/api/properties/{$property->id}/tags/{$tagA->id}")
            ->assertNoContent();

        $ids = $property->refresh()->tags->pluck('id')->all();
        $this->assertSame([$tagB->id], $ids);
    }

    /**
     * TCK-488 — la synchronisation porte sur les ÉQUIPEMENTS, pas sur tous les tags du bien.
     *
     * `sync()` remplaçait la totalité de la table de liaison, alors que `SyncPropertyTagRequest`
     * n'accepte que des ids de type `amenity` : un tag `feature` — ce que `FilterCoverageSeeder`
     * attache couramment — ne pouvait ni être renvoyé (422) ni survivre (détaché). L'écran
     * d'édition n'en affiche aucun : il ne peut pas en répondre.
     */
    public function test_sync_preserves_tags_the_screen_never_shows(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $feature = Tag::factory()->create(['type' => TagType::Feature]);
        $ancienneAmenite = Tag::factory()->create(['type' => TagType::Amenity]);
        $property->tags()->attach([$feature->id, $ancienneAmenite->id]);

        $nouvelleAmenite = Tag::factory()->create(['type' => TagType::Amenity]);

        Sanctum::actingAs($owner);

        $this->postJson("/api/properties/{$property->id}/tags", [
            'tag_ids' => [$nouvelleAmenite->id],
        ])->assertOk();

        $ids = $property->refresh()->tags->pluck('id')->sort()->values()->all();
        $attendus = collect([$feature->id, $nouvelleAmenite->id])->sort()->values()->all();
        $this->assertSame($attendus, $ids);
    }

    public function test_sync_with_empty_array_keeps_non_amenity_tags(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $feature = Tag::factory()->create(['type' => TagType::Feature]);
        $amenite = Tag::factory()->create(['type' => TagType::Amenity]);
        $property->tags()->attach([$feature->id, $amenite->id]);

        Sanctum::actingAs($owner);

        $this->postJson("/api/properties/{$property->id}/tags", ['tag_ids' => []])->assertOk();

        $this->assertSame([$feature->id], $property->refresh()->tags->pluck('id')->all());
    }

    public function test_random_user_cannot_sync_tags(): void
    {
        $property = Property::factory()->create();
        $tag = Tag::factory()->create(['type' => TagType::Amenity]);

        Sanctum::actingAs(User::factory()->create());

        $this->postJson("/api/properties/{$property->id}/tags", [
            'tag_ids' => [$tag->id],
        ])->assertForbidden();
    }

    // ── P330.05 — la forme par gestes (`add_tag_ids`, `remove_tag_ids`) ─────────────────────────────────────────

    /** @return array{0: Property, 1: Tag, 2: Tag, 3: Tag} le bien climatisé, puis climatisation, piscine, garage */
    private function bienClimatise(): array
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        [$clim, $piscine, $garage] = Tag::factory()->count(3)->create(['type' => TagType::Amenity])->all();
        $property->tags()->attach($clim);
        Sanctum::actingAs($owner);

        return [$property, $clim, $piscine, $garage];
    }

    /** @param  list<Tag>  $attendus */
    private function assertPorte(Property $property, array $attendus): void
    {
        $this->assertEqualsCanonicalizing(array_map(fn (Tag $t): int => $t->id, $attendus), $property->tags()->pluck('tags.id')->all());
    }

    public function test_deux_ajouts_partis_de_la_meme_lecture_restent_tous_les_deux(): void
    {
        [$property, $clim, $piscine, $garage] = $this->bienClimatise();

        $this->postJson("/api/properties/{$property->id}/tags", ['add_tag_ids' => [$piscine->id]])->assertOk();
        $this->postJson("/api/properties/{$property->id}/tags", ['add_tag_ids' => [$garage->id], 'remove_tag_ids' => []])->assertOk()->assertJsonCount(3, 'data');

        $this->assertPorte($property, [$clim, $piscine, $garage]);
        $this->assertSame(
            [$property->user_id, $property->user_id],
            DB::table('taggables')->where('taggable_id', $property->id)->whereIn('tag_id', [$piscine->id, $garage->id])->pluck('attached_by_id')->all(),
        );
    }

    public function test_un_retrait_ne_touche_ni_l_ajout_d_un_collegue_ni_un_tag_d_un_autre_type(): void
    {
        [$property, $clim, $piscine] = $this->bienClimatise();
        $feature = Tag::factory()->create(['type' => TagType::Feature]);
        $property->tags()->attach([$piscine->id, $feature->id]);

        // Le tag `feature` est nommé dans les retraits : seuls des équipements se retirent.
        $this->postJson("/api/properties/{$property->id}/tags", ['remove_tag_ids' => [$clim->id, $feature->id]])->assertOk();

        $this->assertPorte($property, [$piscine, $feature]);
    }

    public function test_un_geste_deja_fait_ne_change_rien_et_ne_rend_pas_d_erreur(): void
    {
        [$property, $clim, $piscine] = $this->bienClimatise();

        $this->postJson("/api/properties/{$property->id}/tags", ['add_tag_ids' => [$clim->id], 'remove_tag_ids' => [$piscine->id, 999_999]])->assertOk();

        $this->assertPorte($property, [$clim]);
    }

    public function test_un_equipement_tape_s_ajoute_aux_autres(): void
    {
        [$property, $clim] = $this->bienClimatise();

        $this->postJson("/api/properties/{$property->id}/tags", ['add_tag_ids' => [], 'tag_names' => ['Forage']])->assertOk();

        $this->assertPorte($property, [$clim, Tag::query()->where('name', 'Forage')->sole()]);
    }

    public function test_deux_formes_ensemble_ou_un_geste_contradictoire_sont_refuses(): void
    {
        [$property, $clim, $piscine] = $this->bienClimatise();
        $url = "/api/properties/{$property->id}/tags";

        $this->postJson($url, ['tag_ids' => [$piscine->id], 'add_tag_ids' => [$piscine->id]])->assertStatus(422)->assertJsonValidationErrors(['tag_ids']);
        $this->postJson($url, ['tag_ids' => [], 'remove_tag_ids' => [$clim->id]])->assertStatus(422)->assertJsonValidationErrors(['tag_ids']);
        $this->postJson($url, ['add_tag_ids' => [$piscine->id], 'remove_tag_ids' => [$piscine->id]])->assertStatus(422)->assertJsonValidationErrors(['add_tag_ids.0']);
        $this->postJson($url, [])->assertStatus(422)->assertJsonValidationErrors(['tag_ids']);
        $this->postJson($url, ['add_tag_ids' => [Tag::factory()->create(['type' => TagType::Feature])->id]])->assertStatus(422)->assertJsonValidationErrors(['add_tag_ids.0']);

        $this->assertPorte($property, [$clim]);
    }
}
