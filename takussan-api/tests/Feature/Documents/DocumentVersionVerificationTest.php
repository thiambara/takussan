<?php

namespace Tests\Feature\Documents;

use App\Models\Document;
use App\Models\Enums\DocumentType;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Document\DocumentVersionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

/**
 * TCK-2300 (P231.03) — une nouvelle version remplace le fichier servi (P231.02) : elle vide la
 * vérification et l'échéance de l'ancien, par la voie de TCK-1063 (journal
 * `document_verification_reset`). L'échéance se reprend si la requête en porte une neuve.
 *
 * Une pièce de profil ne se versionne pas : vidée de sa vérification, elle redeviendrait
 * supprimable par son titulaire, ce que TCK-1062 ferme. Elle se renvoie par les assistants.
 *
 * TCK-3204 (P260.05) — la restauration suit la même règle : chaque version sortante garde son échéance, la
 * version restaurée reprend la sienne, ou n'en a plus si elle n'est pas connue.
 */
class DocumentVersionVerificationTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    protected function setUp(): void
    {
        parent::setUp();

        Storage::fake(config('media-library.disk_name'));
        Storage::fake(config('media-library.public_disk_name'));
        $this->owner = User::factory()->create();
    }

    public function test_une_nouvelle_version_vide_la_verification_et_l_echeance_et_le_journalise(): void
    {
        $verificateur = User::factory()->create();
        $verifieeLe = now()->subDay()->startOfSecond();
        $document = $this->document([
            'is_verified' => true,
            'verified_by' => $verificateur->id,
            'verified_at' => $verifieeLe,
            'expiry_date' => now()->addMonth()->toDateString(),
        ]);

        $this->versionner($document)->assertCreated();

        $document->refresh();
        $this->assertFalse($document->is_verified);
        $this->assertNull($document->verified_by);
        $this->assertNull($document->verified_at);
        $this->assertNull($document->expiry_date);

        $journal = Activity::query()
            ->where('event', 'document_verification_reset')
            ->where('subject_type', Document::class)
            ->where('subject_id', $document->id)
            ->sole();
        $this->assertSame($this->owner->id, (int) $journal->causer_id);
        $this->assertSame($verificateur->id, $journal->properties['verified_by']);
        $this->assertSame($verifieeLe->toIso8601String(), $journal->properties['verified_at']);
    }

    public function test_une_echeance_neuve_portee_par_la_version_est_reprise(): void
    {
        $profile = ServiceProviderProfile::factory()->create(['user_id' => $this->owner->id]);
        $document = $this->document([
            'documentable_type' => ServiceProviderProfile::class,
            'documentable_id' => $profile->id,
            'type' => DocumentType::Insurance,
            'expiry_date' => now()->addDays(3)->toDateString(),
        ]);
        $neuve = now()->addYear()->toDateString();

        $this->versionner($document, ['expiry_date' => $neuve])->assertCreated();

        $this->assertSame($neuve, $document->fresh()->expiry_date?->toDateString());
    }

    public function test_une_version_d_un_document_non_verifie_n_ecrit_rien_au_journal(): void
    {
        $document = $this->document();

        $this->versionner($document)->assertCreated();

        $this->assertSame(0, Activity::query()->where('event', 'document_verification_reset')->count());
    }

    public function test_une_piece_de_profil_ne_se_versionne_pas(): void
    {
        $profile = OwnerProfile::factory()->create(['user_id' => $this->owner->id]);
        $document = $this->document([
            'documentable_type' => OwnerProfile::class,
            'documentable_id' => $profile->id,
            'type' => DocumentType::Rib,
            'is_verified' => true,
            'verified_by' => User::factory()->create()->id,
            'verified_at' => now(),
        ]);

        $this->versionner($document)
            ->assertStatus(422)
            ->assertJsonPath('code', 'document.profile_piece_not_versioned');

        $document->refresh();
        $this->assertTrue($document->is_verified);
        $this->assertCount(0, $document->getMedia('versions'));
        // Toujours vérifiée, elle ne se supprime pas par son titulaire (TCK-1062).
        $this->deleteJson("/api/documents/{$document->id}")->assertForbidden();
    }

    public function test_restaurer_une_version_repose_son_echeance_et_vide_la_verification(): void
    {
        $origine = now()->addDays(5)->toDateString();
        $longue = now()->addYear()->toDateString();
        $document = $this->document(['expiry_date' => $origine]);
        $document->addMedia(UploadedFile::fake()->create('v1.pdf', 100, 'application/pdf'))->toMediaCollection('file');
        $v2 = $this->versionner($document, ['expiry_date' => $longue])->assertCreated()->json('data.id');
        $v1 = $document->fresh()->getMedia('versions')->firstWhere('id', '!=', $v2)->id;
        $verificateur = User::factory()->create();
        $document->fresh()->update(['is_verified' => true, 'verified_by' => $verificateur->id, 'verified_at' => now()]);

        $this->restaurer($document, $v1)->assertOk()->assertJsonPath('data.is_active', true);

        $this->getJson("/api/documents/{$document->id}")->assertOk()
            ->assertJsonPath('data.expiry_date', $origine)
            ->assertJsonPath('data.is_verified', false)
            ->assertJsonPath('data.verified_by', null)
            ->assertJsonPath('data.verified_at', null);
        $journal = Activity::query()->where('event', 'document_verification_reset')->sole();
        $this->assertSame($verificateur->id, $journal->properties['verified_by']);
        $this->assertSame($this->owner->id, (int) $journal->causer_id);

        // Et dans l'autre sens : la version 2, sortie par la restauration, a gardé la sienne.
        $this->restaurer($document, $v2)->assertOk();
        $this->assertSame($longue, $document->fresh()->expiry_date?->toDateString());
    }

    /** Une version archivée avant cette règle ne porte pas son échéance : une absente trompe moins qu'une fausse. */
    public function test_restaurer_une_version_a_l_echeance_inconnue_vide_l_echeance(): void
    {
        $document = $this->document();
        $v1 = $this->versionner($document)->assertCreated()->json('data.id');
        $this->versionner($document, ['expiry_date' => now()->addYear()->toDateString()])->assertCreated();
        $media = $document->fresh()->getMedia('versions')->firstWhere('id', $v1);
        $media->forgetCustomProperty('expiry_date')->save();

        $this->restaurer($document, $v1)->assertOk();

        $this->assertNull($document->fresh()->expiry_date);
    }

    /** La version déjà active n'a rien à reprendre : ni échéance vidée, ni vérification perdue. */
    public function test_restaurer_la_version_active_ne_change_rien(): void
    {
        $echeance = now()->addYear()->toDateString();
        $document = $this->document();
        $v1 = $this->versionner($document, ['expiry_date' => $echeance])->assertCreated()->json('data.id');
        $document->fresh()->update(['is_verified' => true, 'verified_by' => $this->owner->id, 'verified_at' => now()]);

        $this->restaurer($document, $v1)->assertOk()->assertJsonPath('data.is_active', true);

        $this->assertSame($echeance, $document->fresh()->expiry_date?->toDateString());
        $this->assertTrue($document->fresh()->is_verified);
        $this->assertSame(0, Activity::query()->where('event', 'document.version.restored')->count());
    }

    public function test_une_piece_de_profil_ne_se_restaure_pas(): void
    {
        $document = $this->document();
        $v1 = $this->versionner($document)->assertCreated()->json('data.id');
        $this->versionner($document)->assertCreated();
        $document->fresh()->update([
            'documentable_type' => OwnerProfile::class,
            'documentable_id' => OwnerProfile::factory()->create(['user_id' => $this->owner->id])->id,
            'type' => DocumentType::Rib,
            'is_verified' => true,
        ]);

        $this->restaurer($document, $v1)->assertStatus(422)->assertJsonPath('code', 'document.profile_piece_not_versioned');

        $this->assertTrue($document->fresh()->is_verified);
        $this->assertNotSame($v1, $document->fresh()->activeVersion()?->id);
    }

    /** Deux gestes simultanés se sérialisent : la ligne du document est verrouillée avant la lecture des versions. */
    public function test_la_restauration_prend_le_verrou_de_l_envoi_avant_de_lire_les_versions(): void
    {
        $document = $this->document();
        $v1 = $this->versionner($document)->assertCreated()->json('data.id');
        $this->versionner($document)->assertCreated();
        $requetes = [];
        DB::listen(function ($q) use (&$requetes): void {
            $requetes[] = $q->sql;
        });

        app(DocumentVersionService::class)->restoreVersion($document->fresh(), $v1, $this->owner);

        $verrou = array_find_key($requetes, fn (string $sql) => str_contains($sql, '"documents"') && str_contains($sql, 'for update'));
        $versions = array_find_key($requetes, fn (string $sql) => str_contains($sql, 'from "media"'));
        $this->assertNotNull($verrou);
        $this->assertLessThan($versions, $verrou);
    }

    /** @param  array<string, mixed>  $attributes */
    private function document(array $attributes = []): Document
    {
        $property = Property::factory()->create(['user_id' => $this->owner->id]);

        return Document::factory()->create([
            'documentable_id' => $property->id,
            'documentable_type' => Property::class,
            'uploaded_by' => $this->owner->id,
            'type' => DocumentType::Other,
            'is_verified' => false,
            'verified_by' => null,
            'verified_at' => null,
            ...$attributes,
        ]);
    }

    private function restaurer(Document $document, int $version)
    {
        Sanctum::actingAs($this->owner);

        return $this->postJson("/api/documents/{$document->id}/versions/{$version}/restore");
    }

    /** @param  array<string, mixed>  $extra */
    private function versionner(Document $document, array $extra = [])
    {
        Sanctum::actingAs($this->owner);

        return $this->postJson("/api/documents/{$document->id}/versions", [
            'file' => UploadedFile::fake()->create('v2.pdf', 100, 'application/pdf'),
            ...$extra,
        ]);
    }
}
