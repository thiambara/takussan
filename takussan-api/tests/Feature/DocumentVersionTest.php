<?php

namespace Tests\Feature;

use App\Models\Customer;
use App\Models\Document;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Services\Document\DocumentVersionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Exceptions;
use Illuminate\Support\Facades\Storage;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\RemoteDiskFake;
use Tests\TestCase;

/**
 * Feature tests for TCK-097 — Document version history.
 *
 * Tests cover AC1 through AC8:
 *   AC1  POST /documents/{id}/versions creates media in `versions` collection, is_active=true
 *   AC2  Previous active version becomes is_active=false in same transaction (never 2 actives)
 *   AC3  GET  /documents/{id}/versions returns ordered list, one active
 *   AC4  POST /documents/{id}/versions/{versionId}/restore rebases without losing history
 *   AC5  Each upload/restore appears in ActivityLog with actor + version_number + comment
 *   AC6  Soft-cap: beyond 20 versions, oldest is purged from disk but still in ActivityLog
 *   AC7  (UI — not testable via feature test, skipped)
 *   AC8  User without documents.update receives 403 on upload-version and restore
 */
class DocumentVersionTest extends TestCase
{
    use RefreshDatabase;

    private DocumentVersionService $service;

    protected function setUp(): void
    {
        parent::setUp();

        // TCK-538 : les deux disques de médias — le privé est le défaut (ADR-0029 §3).
        Storage::fake(config('media-library.disk_name'));
        Storage::fake(config('media-library.public_disk_name'));

        $this->service = app(DocumentVersionService::class);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AC1 — Upload creates media in `versions`, is_active = true
    // ─────────────────────────────────────────────────────────────────────────

    public function test_upload_version_creates_media_in_versions_collection(): void
    {
        $user = User::factory()->create();
        $document = $this->makeDocument($user);

        $response = $this->actingAs($user)->postJson(
            "/api/documents/{$document->id}/versions",
            ['file' => UploadedFile::fake()->create('v1.pdf', 100, 'application/pdf')],
        );

        $response->assertStatus(201);
        $response->assertJsonPath('data.is_active', true);
        $response->assertJsonPath('data.version_number', 1);

        $document->refresh();
        $this->assertCount(1, $document->getMedia('versions'));
        $active = $document->activeVersion();
        $this->assertNotNull($active);
        $this->assertTrue((bool) $active->getCustomProperty('is_active'));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AC2 — Previous active becomes is_active=false (never 2 actives at once)
    // ─────────────────────────────────────────────────────────────────────────

    public function test_previous_active_version_becomes_inactive_on_new_upload(): void
    {
        $user = User::factory()->create();
        $document = $this->makeDocument($user);

        // Upload v1.
        $this->actingAs($user)->postJson(
            "/api/documents/{$document->id}/versions",
            ['file' => UploadedFile::fake()->create('v1.pdf', 100, 'application/pdf')],
        )->assertStatus(201);

        // Upload v2.
        $this->actingAs($user)->postJson(
            "/api/documents/{$document->id}/versions",
            ['file' => UploadedFile::fake()->create('v2.pdf', 200, 'application/pdf')],
        )->assertStatus(201);

        $document->refresh();
        $all = $document->getMedia('versions');
        $this->assertCount(2, $all);

        $activeCount = $all->filter(fn ($m) => (bool) $m->getCustomProperty('is_active'))->count();
        $this->assertEquals(1, $activeCount, 'Exactly one version must be active.');

        $active = $document->activeVersion();
        $this->assertEquals(2, $active->getCustomProperty('version_number'));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AC3 — GET /versions returns ordered list, one active
    // ─────────────────────────────────────────────────────────────────────────

    public function test_list_versions_returns_ordered_list_with_single_active(): void
    {
        $user = User::factory()->create();
        $document = $this->makeDocument($user);

        foreach (['v1.pdf', 'v2.pdf', 'v3.pdf'] as $name) {
            $this->service->uploadVersion($document, UploadedFile::fake()->create($name, 100, 'application/pdf'), $user);
        }

        $response = $this->actingAs($user)->getJson("/api/documents/{$document->id}/versions");
        $response->assertOk();

        $versions = $response->json('data');
        $this->assertCount(3, $versions);
        // Latest first (v3 at index 0).
        $this->assertEquals(3, $versions[0]['version_number']);
        $this->assertTrue($versions[0]['is_active']);
        $this->assertFalse($versions[1]['is_active']);
        $this->assertFalse($versions[2]['is_active']);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AC4 — Restore rebases without losing history
    // ─────────────────────────────────────────────────────────────────────────

    public function test_restore_version_rebases_without_losing_history(): void
    {
        $user = User::factory()->create();
        $document = $this->makeDocument($user);

        $v1 = $this->service->uploadVersion($document, UploadedFile::fake()->create('v1.pdf', 100, 'application/pdf'), $user);
        $this->service->uploadVersion($document, UploadedFile::fake()->create('v2.pdf', 200, 'application/pdf'), $user);

        $response = $this->actingAs($user)->postJson(
            "/api/documents/{$document->id}/versions/{$v1->id}/restore",
        );

        $response->assertOk();
        $response->assertJsonPath('data.version_number', 1);
        $response->assertJsonPath('data.is_active', true);

        $document->refresh();
        $this->assertCount(2, $document->getMedia('versions'), 'Both versions must still exist.');

        $active = $document->activeVersion();
        $this->assertEquals($v1->id, $active->id);
    }

    /**
     * TCK-3429 (P289.05) — une version au fichier perdu se restaurait en 200 et devenait le fichier servi : un
     * document lisible cessait de l'être. Refusée ; sur un disque en panne, l'échec n'écrit rien non plus.
     */
    public function test_une_version_au_fichier_perdu_ne_se_restaure_pas(): void
    {
        RemoteDiskFake::install('r2-private');
        $user = User::factory()->create();
        $document = $this->makeDocument($user);
        $v1 = $this->service->uploadVersion($document, UploadedFile::fake()->create('v1.pdf', 100, 'application/pdf'), $user);
        $v2 = $this->service->uploadVersion($document, UploadedFile::fake()->create('v2.pdf', 100, 'application/pdf'), $user);
        $echeance = now()->addMonth()->toDateString();
        $document->forceFill(['is_verified' => true, 'expiry_date' => $echeance])->save();
        $url = "/api/documents/{$document->id}/versions/{$v1->id}/restore";
        $inchange = function () use ($document, $v2, $echeance): void {
            $this->assertSame($v2->id, $this->service->activeVersion($document)?->id);
            $this->assertTrue($document->refresh()->is_verified);
            $this->assertSame($echeance, $document->expiry_date?->toDateString());
            $this->assertSame(0, Activity::where('event', 'document.version.restored')->count());
        };

        RemoteDiskFake::pendantUnePanne(fn () => $this->actingAs($user)->postJson($url)->assertStatus(500));
        $inchange();

        $chemin = $v1->getPathRelativeToRoot();
        $octets = Storage::disk('r2-private')->get($chemin);
        Storage::disk('r2-private')->delete($chemin);
        $messages = [
            'fr' => 'Le fichier de cette version est introuvable : elle ne peut pas être restaurée.',
            'en' => "This version's file cannot be found: it cannot be restored.",
            'wo' => 'Le fichier de cette version est introuvable : elle ne peut pas être restaurée.',
        ];
        foreach ($messages as $langue => $message) {
            $this->actingAs($user)->postJson($url, [], ['Accept-Language' => $langue])
                ->assertUnprocessable()
                ->assertJsonPath('code', 'document.version_file_missing')
                ->assertJsonPath('message', $message);
        }
        $inchange();

        Storage::disk('r2-private')->put($chemin, $octets);
        $this->actingAs($user)->postJson($url)->assertOk();
        $this->assertSame($v1->id, $this->service->activeVersion($document)?->id);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AC5 — ActivityLog entries for upload and restore
    // ─────────────────────────────────────────────────────────────────────────

    public function test_upload_logs_activity_with_required_properties(): void
    {
        $user = User::factory()->create();
        $document = $this->makeDocument($user);

        $this->actingAs($user)->postJson(
            "/api/documents/{$document->id}/versions",
            [
                'file' => UploadedFile::fake()->create('v1.pdf', 100, 'application/pdf'),
                'comment' => 'Initial upload comment',
            ],
        )->assertStatus(201);

        $log = Activity::where('event', 'document.version.uploaded')->first();
        $this->assertNotNull($log);
        $this->assertEquals($user->id, $log->causer_id);
        $this->assertEquals($document->id, $log->subject_id);
        $this->assertEquals(1, $log->properties['version_number']);
        $this->assertEquals('Initial upload comment', $log->properties['comment']);
    }

    public function test_restore_logs_activity(): void
    {
        $user = User::factory()->create();
        $document = $this->makeDocument($user);

        $v1 = $this->service->uploadVersion($document, UploadedFile::fake()->create('v1.pdf', 100, 'application/pdf'), $user);
        $this->service->uploadVersion($document, UploadedFile::fake()->create('v2.pdf', 100, 'application/pdf'), $user);

        $this->actingAs($user)->postJson(
            "/api/documents/{$document->id}/versions/{$v1->id}/restore",
        )->assertOk();

        $log = Activity::where('event', 'document.version.restored')->first();
        $this->assertNotNull($log);
        $this->assertEquals($user->id, $log->causer_id);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AC6 — Soft-cap: oldest purged from disk, still traceable via ActivityLog
    // ─────────────────────────────────────────────────────────────────────────

    public function test_soft_cap_purges_oldest_version_from_disk(): void
    {
        $user = User::factory()->create();
        $document = $this->makeDocument($user);

        // Upload VERSION_CAP + 1 versions (21).
        for ($i = 1; $i <= DocumentVersionService::VERSION_CAP + 1; $i++) {
            $this->service->uploadVersion(
                $document,
                UploadedFile::fake()->create("v{$i}.pdf", 10, 'application/pdf'),
                $user,
            );
        }

        $document->refresh();
        $this->assertCount(
            DocumentVersionService::VERSION_CAP,
            $document->getMedia('versions'),
            'Oldest version must be purged from media table.'
        );

        $purgeLog = Activity::where('event', 'document.version.purged')->first();
        $this->assertNotNull($purgeLog, 'Purge event must be logged in ActivityLog.');
        $this->assertEquals(1, $purgeLog->properties['version_number'], 'Version 1 must be the purged one.');
    }

    /**
     * P231.05 (TCK-2239) — au-delà du plafond, le numéro suit le plus grand existant : il valait
     * `count() + 1`, soit 21 à chaque envoi une fois les 20 versions atteintes.
     */
    public function test_les_numeros_restent_distincts_et_croissants_au_dela_du_plafond(): void
    {
        $user = User::factory()->create();
        $document = $this->makeDocument($user);

        $numeros = [];
        for ($i = 1; $i <= DocumentVersionService::VERSION_CAP + 2; $i++) {
            $numeros[] = $this->service->uploadVersion(
                $document,
                UploadedFile::fake()->create("v{$i}.pdf", 10, 'application/pdf'),
                $user,
            )->getCustomProperty('version_number');
        }

        $this->assertSame(range(1, DocumentVersionService::VERSION_CAP + 2), $numeros);

        $restants = $this->service->listVersions($document)
            ->map(fn ($m) => $m->getCustomProperty('version_number'))
            ->sort()->values()->all();
        $this->assertSame(range(3, DocumentVersionService::VERSION_CAP + 2), $restants);

        $purges = Activity::where('event', 'document.version.purged')
            ->orderBy('id')->get()->map(fn ($a) => $a->properties['version_number'])->all();
        $this->assertSame([1, 2], $purges);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // AC8 — 403 for users without upload rights
    // ─────────────────────────────────────────────────────────────────────────

    public function test_unauthorized_user_gets_403_on_upload(): void
    {
        $owner = User::factory()->create();
        $stranger = User::factory()->create();
        $document = $this->makeDocument($owner);

        $this->actingAs($stranger)->postJson(
            "/api/documents/{$document->id}/versions",
            ['file' => UploadedFile::fake()->create('v1.pdf', 100, 'application/pdf')],
        )->assertStatus(403);
    }

    public function test_unauthorized_user_gets_403_on_restore(): void
    {
        $owner = User::factory()->create();
        $stranger = User::factory()->create();
        $document = $this->makeDocument($owner);

        $v1 = $this->service->uploadVersion($document, UploadedFile::fake()->create('v1.pdf', 100, 'application/pdf'), $owner);

        $this->actingAs($stranger)->postJson(
            "/api/documents/{$document->id}/versions/{$v1->id}/restore",
        )->assertStatus(403);
    }

    /**
     * TCK-1140 (P64.01) — ajouter ou restaurer une version, c'est modifier le document (TCK-097) :
     * le locataire du bail, qui le lit, ne remplace pas le fichier du bailleur. L'auteur garde le
     * geste, et la liste des versions reste ouverte au locataire.
     */
    public function test_le_locataire_ne_televerse_ni_ne_restaure_une_version_du_document_du_bailleur(): void
    {
        $landlord = User::factory()->create();
        $tenantUser = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $landlord->id]);
        $lease = Lease::factory()->create([
            'property_id' => $property->id,
            'landlord_id' => $landlord->id,
            'tenant_id' => Customer::factory()->create(['user_id' => $tenantUser->id])->id,
        ]);
        $document = Document::factory()->create([
            'documentable_id' => $lease->id,
            'documentable_type' => Lease::class,
            'uploaded_by' => $landlord->id,
        ]);
        $v1 = $this->service->uploadVersion($document, UploadedFile::fake()->create('v1.pdf', 100, 'application/pdf'), $landlord);

        $this->actingAs($tenantUser)->getJson("/api/documents/{$document->id}/versions")->assertOk();
        $this->actingAs($tenantUser)->postJson(
            "/api/documents/{$document->id}/versions",
            ['file' => UploadedFile::fake()->create('locataire.pdf', 100, 'application/pdf')],
        )->assertStatus(403);
        $this->actingAs($tenantUser)->postJson(
            "/api/documents/{$document->id}/versions/{$v1->id}/restore",
        )->assertStatus(403);
        $this->assertCount(1, $document->refresh()->getMedia('versions'));

        $this->actingAs($landlord)->postJson(
            "/api/documents/{$document->id}/versions",
            ['file' => UploadedFile::fake()->create('v2.pdf', 100, 'application/pdf')],
        )->assertStatus(201);
        $this->actingAs($landlord)->postJson(
            "/api/documents/{$document->id}/versions/{$v1->id}/restore",
        )->assertOk();
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Single-active invariant — service-level unit
    // ─────────────────────────────────────────────────────────────────────────

    /** TCK-2898 — au premier remplacement, le fichier d'origine devient la version 1 (inactive) : 2 versions. */
    public function test_le_fichier_d_origine_devient_la_version_1_au_premier_remplacement(): void
    {
        $user = User::factory()->create();
        $document = $this->makeDocument($user);
        $document->addMedia(UploadedFile::fake()->create('carte.pdf', 10, 'application/pdf'))->toMediaCollection('file');

        $this->service->uploadVersion($document, UploadedFile::fake()->create('nouvelle.pdf', 10, 'application/pdf'), $user);
        $this->service->uploadVersion($document, UploadedFile::fake()->create('troisieme.pdf', 10, 'application/pdf'), $user);

        $versions = $this->service->listVersions($document);
        $this->assertSame([3, 2, 1], $versions->map(fn ($m) => (int) $m->getCustomProperty('version_number'))->all());
        $this->assertSame('carte.pdf', $versions->last()->file_name);
        $this->assertFalse((bool) $versions->last()->getCustomProperty('is_active'));
        $this->assertSame($user->id, $versions->last()->getCustomProperty('uploaded_by_id'));
        $this->assertSame(1, $versions->filter(fn ($m) => (bool) $m->getCustomProperty('is_active'))->count());
        $this->assertSame('troisieme.pdf', $document->fresh()->currentFile()?->file_name);
        $this->assertFalse(Activity::where('event', 'document.version.uploaded')->get()->contains(fn ($a) => isset($a->properties['original_missing'])));
    }

    /**
     * TCK-3427 (P289.04) — le fichier d'origine perdu, la copie en version 1 levait et l'envoi rendait 500 : le seul
     * geste qui répare le document était fermé. L'envoi aboutit sans l'original, et le dit au journal.
     */
    public function test_un_original_perdu_n_empeche_pas_la_nouvelle_version(): void
    {
        Exceptions::fake();
        RemoteDiskFake::install('r2-private');
        $user = User::factory()->create();
        $document = $this->makeDocument($user);
        $original = $document->addMedia(UploadedFile::fake()->createWithContent('carte.pdf', 'V0'))->toMediaCollection('file');
        Storage::disk('r2-private')->delete($original->getPathRelativeToRoot());

        $this->actingAs($user)->postJson(
            "/api/documents/{$document->id}/versions",
            ['file' => UploadedFile::fake()->create('nouvelle.pdf', 10, 'application/pdf')],
        )->assertCreated()->assertJsonPath('data.version_number', 1)->assertJsonPath('data.is_active', true);

        Exceptions::assertReportedCount(1);
        $this->assertSame('nouvelle.pdf', $document->fresh()->currentFile()?->file_name);
        $this->assertModelExists($original);
        $this->assertTrue(Activity::where('event', 'document.version.uploaded')->sole()->properties['original_missing']);
    }

    /** TCK-3427 — un disque qui ne répond pas n'a rien perdu : l'envoi échoue, et rien ne s'écrit. */
    public function test_un_disque_en_panne_fait_echouer_l_envoi_sans_rien_ecrire(): void
    {
        RemoteDiskFake::install('r2-private');
        $user = User::factory()->create();
        $document = $this->makeDocument($user);
        $document->addMedia(UploadedFile::fake()->createWithContent('carte.pdf', 'V0'))->toMediaCollection('file');
        $document->forceFill(['is_verified' => true])->save();

        // Écriture saine comprise : c'est bien la présence illisible qui arrête l'envoi, pas l'écriture qui suit.
        foreach ([false, true] as $ecritureSaine) {
            RemoteDiskFake::pendantUnePanne(fn () => $this->actingAs($user)->postJson(
                "/api/documents/{$document->id}/versions",
                ['file' => UploadedFile::fake()->create('nouvelle.pdf', 10, 'application/pdf')],
            )->assertServerError(), ecritureSaine: $ecritureSaine);
        }

        $this->assertCount(0, $this->service->listVersions($document));
        $this->assertTrue($document->fresh()->is_verified);
        $this->assertSame(0, Activity::where('event', 'document.version.uploaded')->count());
    }

    public function test_service_enforces_single_active_invariant(): void
    {
        $user = User::factory()->create();
        $document = $this->makeDocument($user);

        for ($i = 0; $i < 5; $i++) {
            $this->service->uploadVersion($document, UploadedFile::fake()->create("v{$i}.pdf", 10, 'application/pdf'), $user);
        }

        $all = $document->getMedia('versions');
        $activeCount = $all->filter(fn ($m) => (bool) $m->getCustomProperty('is_active'))->count();

        $this->assertEquals(1, $activeCount);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // Helpers
    // ─────────────────────────────────────────────────────────────────────────

    private function makeDocument(User $user): Document
    {
        $property = Property::factory()->create(['user_id' => $user->id]);

        return Document::factory()->create([
            'documentable_id' => $property->id,
            'documentable_type' => Property::class,
            'uploaded_by' => $user->id,
        ]);
    }
}
