<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Document;
use App\Models\Enums\DocumentType;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use Illuminate\Filesystem\FilesystemAdapter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use League\Flysystem\Config;
use League\Flysystem\Filesystem as Flysystem;
use League\Flysystem\Local\LocalFilesystemAdapter;
use League\Flysystem\UnableToWriteFile;
use Tests\TestCase;

class DocumentTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Storage::fake('local');
    }

    public function test_owner_can_upload_document_to_property(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);

        Sanctum::actingAs($owner);

        $this->postJson('/api/documents', [
            'documentable_type' => 'property',
            'documentable_id' => $property->id,
            'name' => 'Title deed',
            'type' => DocumentType::Other->value,
            'file' => UploadedFile::fake()->create('deed.pdf', 100, 'application/pdf'),
        ])->assertCreated()
            ->assertJsonPath('data.name', 'Title deed')
            ->assertJsonPath('data.type', DocumentType::Other->value);

        $this->assertDatabaseCount('documents', 1);
    }

    public function test_random_user_cannot_upload_document_to_property_they_dont_own(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $other = User::factory()->create();

        Sanctum::actingAs($other);

        $this->postJson('/api/documents', [
            'documentable_type' => 'property',
            'documentable_id' => $property->id,
            'name' => 'Title deed',
            'type' => DocumentType::Other->value,
            'file' => UploadedFile::fake()->create('deed.pdf', 100, 'application/pdf'),
        ])->assertNotFound()
            ->assertJsonPath('code', 'document.owner_not_found');
    }

    /**
     * TCK-732 (P03.06) — un porteur interdit et un porteur introuvable rendent la même réponse :
     * sans cela, `POST /api/documents` dit si un bien d'une autre agence existe.
     */
    public function test_forbidden_owner_and_missing_owner_get_the_same_response(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $other = User::factory()->create();

        Sanctum::actingAs($other);

        $post = fn (int $id) => $this->postJson('/api/documents', [
            'documentable_type' => 'property',
            'documentable_id' => $id,
            'name' => 'Title deed',
            'type' => DocumentType::Other->value,
            'file' => UploadedFile::fake()->create('deed.pdf', 100, 'application/pdf'),
        ]);

        $interdit = $post($property->id);
        $introuvable = $post($property->id + 1000);

        $introuvable->assertNotFound();
        $this->assertSame($introuvable->status(), $interdit->status());
        $this->assertSame($introuvable->json(), $interdit->json());
        $this->assertDatabaseCount('documents', 0);
    }

    public function test_unsupported_documentable_type_returns_422(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->postJson('/api/documents', [
            'documentable_type' => 'unsupported',
            'documentable_id' => 1,
            'name' => 'Test',
            'type' => DocumentType::Other->value,
            'file' => UploadedFile::fake()->create('x.pdf', 10, 'application/pdf'),
        ])->assertStatus(422);
    }

    public function test_owner_sees_own_documents_only_by_default(): void
    {
        $userA = User::factory()->create();
        $userB = User::factory()->create();

        $propertyA = Property::factory()->create(['user_id' => $userA->id]);
        $propertyB = Property::factory()->create(['user_id' => $userB->id]);

        Document::factory()->create([
            'documentable_id' => $propertyA->id,
            'documentable_type' => Property::class,
            'uploaded_by' => $userA->id,
        ]);
        Document::factory()->create([
            'documentable_id' => $propertyB->id,
            'documentable_type' => Property::class,
            'uploaded_by' => $userB->id,
        ]);

        Sanctum::actingAs($userA);

        $response = $this->getJson('/api/documents')->assertOk();
        $this->assertCount(1, $response->json('data'));
    }

    public function test_uploader_can_delete_own_document(): void
    {
        $user = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $user->id]);

        $document = Document::factory()->create([
            'documentable_id' => $property->id,
            'documentable_type' => Property::class,
            'uploaded_by' => $user->id,
        ]);

        Sanctum::actingAs($user);

        $this->deleteJson("/api/documents/{$document->id}")->assertNoContent();
        $this->assertSoftDeleted('documents', ['id' => $document->id]);
    }

    public function test_non_uploader_cannot_delete_document(): void
    {
        $uploader = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $uploader->id]);

        $document = Document::factory()->create([
            'documentable_id' => $property->id,
            'documentable_type' => Property::class,
            'uploaded_by' => $uploader->id,
        ]);

        Sanctum::actingAs(User::factory()->create());

        $this->deleteJson("/api/documents/{$document->id}")->assertForbidden();
    }

    /**
     * TCK-1062 (P64.03) — une pièce de profil vérifiée ne se supprime plus par son titulaire :
     * le fichier, sinon, partait 90 jours plus tard par `media:cleanup`. Non vérifiée, elle se
     * supprime toujours.
     */
    public function test_holder_cannot_delete_verified_profile_piece(): void
    {
        $user = User::factory()->create();
        $profile = OwnerProfile::factory()->create(['user_id' => $user->id]);
        $piece = fn (bool $verified) => Document::factory()->create([
            'documentable_id' => $profile->id,
            'documentable_type' => OwnerProfile::class,
            'uploaded_by' => $user->id,
            'type' => DocumentType::Rib->value,
            'is_verified' => $verified,
        ]);
        $verifiee = $piece(true);
        $nonVerifiee = $piece(false);

        Sanctum::actingAs($user);

        $this->deleteJson("/api/documents/{$verifiee->id}")->assertForbidden();
        $this->assertNotSoftDeleted('documents', ['id' => $verifiee->id]);

        $this->deleteJson("/api/documents/{$nonVerifiee->id}")->assertNoContent();
        $this->assertSoftDeleted('documents', ['id' => $nonVerifiee->id]);
    }

    /**
     * TCK-3090 (ADR-0144) — vérifier une pièce était un geste du seul super-admin, sur une route qui n'est
     * pas celle de la console : hors d'elle, il est refusé comme tout compte.
     */
    public function test_super_admin_cannot_verify_document_outside_the_console(): void
    {
        $agency = Agency::factory()->create();
        $admin = User::factory()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($admin, 'super_admin');

        $user = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $user->id]);
        $document = Document::factory()->create([
            'documentable_id' => $property->id,
            'documentable_type' => Property::class,
            'uploaded_by' => $user->id,
        ]);

        Sanctum::actingAs($admin);

        $this->postJson("/api/documents/{$document->id}/verify")
            ->assertForbidden()
            ->assertJsonPath('code', 'document.verify_forbidden');
        $this->assertFalse((bool) $document->fresh()->is_verified);
    }

    public function test_non_admin_cannot_verify_document(): void
    {
        $user = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $user->id]);
        $document = Document::factory()->create([
            'documentable_id' => $property->id,
            'documentable_type' => Property::class,
            'uploaded_by' => $user->id,
        ]);

        Sanctum::actingAs($user);

        $this->postJson("/api/documents/{$document->id}/verify")->assertForbidden();
    }

    public function test_missing_file_returns_422(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);

        Sanctum::actingAs($owner);

        $this->postJson('/api/documents', [
            'documentable_type' => 'property',
            'documentable_id' => $property->id,
            'name' => 'Test',
            'type' => DocumentType::Other->value,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['file']);
    }

    public function test_invalid_type_returns_422(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);

        Sanctum::actingAs($owner);

        $this->postJson('/api/documents', [
            'documentable_type' => 'property',
            'documentable_id' => $property->id,
            'name' => 'Test',
            'type' => 'not_a_type',
            'file' => UploadedFile::fake()->create('x.pdf', 10, 'application/pdf'),
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['type']);
    }

    private function deposer(Property $property): TestResponse
    {
        return $this->postJson('/api/documents', [
            'documentable_type' => 'property',
            'documentable_id' => $property->id,
            'name' => 'Titre foncier',
            'type' => DocumentType::Other->value,
            'file' => UploadedFile::fake()->create('titre.pdf', 100, 'application/pdf'),
        ]);
    }

    /**
     * TCK-3148 (P260.06) — un dépôt refusé ne crée rien : la ligne et son fichier vont ensemble. Avant,
     * la ligne restait sans fichier dans la liste, et chaque nouvel essai en ajoutait une.
     */
    public function test_a_refused_file_leaves_no_document(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        Sanctum::actingAs($owner);
        config(['media-library.disk_name' => 'disque-absent']);

        $this->deposer($property)->assertUnprocessable()->assertJsonPath('code', 'media.file_rejected');

        $this->assertSame(0, Document::withTrashed()->count());
        $this->assertDatabaseCount('media', 0);
    }

    /** TCK-3148 (P260.06) — le disque existe et son écriture lève, comme R2 en panne : rien ne reste non plus. */
    public function test_a_failed_write_leaves_neither_document_nor_media(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        Sanctum::actingAs($owner);
        $enPanne = new class(storage_path('framework/testing/disks')) extends LocalFilesystemAdapter
        {
            public function writeStream(string $path, $contents, Config $config): void
            {
                throw UnableToWriteFile::atLocation($path, 'panne simulée');
            }
        };
        Storage::set('disque-en-panne', new FilesystemAdapter(new Flysystem($enPanne), $enPanne, ['throw' => true]));
        config(['filesystems.disks.disque-en-panne' => ['driver' => 'local'], 'media-library.disk_name' => 'disque-en-panne']);

        $this->deposer($property)->assertServerError();

        $this->assertSame(0, Document::withTrashed()->count());
        $this->assertDatabaseCount('media', 0);
    }
}
