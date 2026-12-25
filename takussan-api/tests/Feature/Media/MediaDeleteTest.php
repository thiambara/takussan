<?php

namespace Tests\Feature\Media;

use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Tests\TestCase;

/** TCK-3696 (P310.06) — `DELETE /api/media/{media}` est retirée : une pièce ne se retire que par la route de son objet. */
class MediaDeleteTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        // TCK-538 : les deux disques de médias — le privé est le défaut (ADR-0029 §3).
        Storage::fake(config('media-library.disk_name'));
        Storage::fake(config('media-library.public_disk_name'));
    }

    protected function uploadFor(User $user): int
    {
        Sanctum::actingAs($user);
        $response = $this->postJson('/api/media', [
            'file' => UploadedFile::fake()->image('pic.jpg', 300, 300),
            'collection' => 'photos',
            'model_type' => User::class,
            'model_id' => $user->id,
        ])->assertCreated();

        return (int) $response->json('data.id');
    }

    /** Ni son auteur, ni un tiers, ni la plateforme : aucune route n'efface une pièce sans passer par son objet. */
    public function test_personne_n_efface_un_media_par_la_route_generique(): void
    {
        $owner = User::factory()->create();
        $id = $this->uploadFor($owner);
        $path = Media::query()->findOrFail($id)->getPathRelativeToRoot();
        $admin = User::factory()->create();
        $this->materializeRoleProfile($admin, 'super_admin');

        foreach (['auteur' => $owner, 'tiers' => User::factory()->create(), 'plateforme' => $admin] as $qui => $compte) {
            Sanctum::actingAs($compte);
            $this->assertContains($this->deleteJson("/api/media/{$id}")->status(), [404, 405], $qui);
        }

        $this->assertDatabaseHas('media', ['id' => $id]);
        Storage::disk(config('media-library.disk_name'))->assertExists($path);
    }

    /** La route de l'objet retire la ligne ET le fichier. */
    public function test_la_route_du_bien_retire_aussi_le_fichier(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id, 'agency_id' => null]);
        $media = $property->addMedia(UploadedFile::fake()->image('pic.jpg', 300, 300))->toMediaCollection('photos');
        $path = $media->getPathRelativeToRoot();
        Storage::disk($media->disk)->assertExists($path);

        Sanctum::actingAs($owner);
        $this->deleteJson("/api/properties/{$property->id}/media/{$media->id}")->assertNoContent();

        $this->assertDatabaseMissing('media', ['id' => $media->id]);
        Storage::disk($media->disk)->assertMissing($path);
    }
}
