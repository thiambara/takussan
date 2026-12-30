<?php

namespace Tests\Feature\Kyc;

use App\Models\Agency;
use App\Models\Document;
use App\Models\Enums\AgencyKind;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\DisqueEnPanne;

/**
 * TCK-3264 (P272.01, P272.03) — une pièce dont le fichier ne s'écrit pas ne compte pas : ni dans le
 * dossier d'une agence, ni dans celui d'un profil, dont la pièce déjà vérifiée reste intacte.
 */
class DepotDePieceEnPanneTest extends ApiTestCase
{
    use RefreshDatabase;

    /** P272.01 — trois dépôts en panne laissaient trois lignes, et le dossier se soumettait. */
    public function test_un_dossier_d_agence_sans_fichier_ne_se_soumet_pas(): void
    {
        $agency = Agency::factory()->create(['kind' => AgencyKind::Standard]);
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        $panne = DisqueEnPanne::prive();
        foreach (['rccm' => [], 'ninea' => [], 'director_id' => ['expires_at' => now()->addYear()->toDateString()]] as $type => $extra) {
            $this->post("/api/agencies/{$agency->id}/kyc/documents", [
                'document_type' => $type,
                'document' => UploadedFile::fake()->create("{$type}.pdf", 20, 'application/pdf'),
            ] + $extra, ['Accept' => 'application/json'])->assertServerError();
        }
        $this->assertDatabaseCount('media', 0);

        $panne->reparer();
        $this->postJson("/api/agencies/{$agency->id}/kyc/submit")
            ->assertUnprocessable()
            ->assertJsonPath('code', 'kyc.documents_missing');
    }

    /** @return array<string, array{0: class-string<Model>, 1: string}> */
    public static function profils(): array
    {
        return [
            'bailleur' => [OwnerProfile::class, 'owner-profiles'],
            'agent' => [AgentProfile::class, 'agent-profiles'],
            'prestataire' => [ServiceProviderProfile::class, 'profiles'],
        ];
    }

    /** P272.03 — le remplacement en panne retirait la vérification et renommait l'ancien fichier. */
    #[DataProvider('profils')]
    public function test_un_remplacement_en_panne_garde_la_piece_verifiee(string $classe, string $segment): void
    {
        $profil = $this->profil($classe);
        $this->envoyer($segment, $profil, 'bonne.pdf')->assertCreated();
        $piece = Document::query()->sole();
        $verificateur = User::factory()->create();
        $piece->forceFill(['is_verified' => true, 'verified_by' => $verificateur->id, 'verified_at' => now()])->save();
        $fichier = $piece->getFirstMedia('file');

        DisqueEnPanne::prive();
        $this->envoyer($segment, $profil, 'remplacante.pdf')->assertServerError();

        $piece = Document::query()->sole();
        $this->assertTrue($piece->is_verified);
        $this->assertSame($verificateur->id, $piece->verified_by);
        $this->assertNotNull($piece->verified_at);
        $this->assertSame('bonne.pdf', $piece->name);
        $this->assertSame([$fichier->id], $piece->getMedia('file')->pluck('id')->all());
        Storage::disk($fichier->disk)->assertExists($fichier->getPathRelativeToRoot());
    }

    /** P272.03 — un premier dépôt en panne laissait une pièce « envoyée », que la soumission comptait. */
    #[DataProvider('profils')]
    public function test_un_premier_depot_en_panne_laisse_la_piece_manquante(string $classe, string $segment): void
    {
        $profil = $this->profil($classe);

        DisqueEnPanne::prive();
        $this->envoyer($segment, $profil, 'cni.pdf')->assertServerError();

        $this->assertSame(0, Document::withTrashed()->count());
        $this->assertDatabaseCount('media', 0);
    }

    /** @param  class-string<Model>  $classe */
    private function profil(string $classe): Model
    {
        $titulaire = User::factory()->create();
        Sanctum::actingAs($titulaire);

        return $classe::factory()->create(['user_id' => $titulaire->id]);
    }

    private function envoyer(string $segment, Model $profil, string $nom): TestResponse
    {
        return $this->post("/api/me/{$segment}/{$profil->getKey()}/kyc/upload", [
            'file' => UploadedFile::fake()->create($nom, 200, 'application/pdf'),
            'kind' => 'cni',
        ], ['Accept' => 'application/json']);
    }
}
