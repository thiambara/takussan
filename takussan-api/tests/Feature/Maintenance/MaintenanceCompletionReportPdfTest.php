<?php

namespace Tests\Feature\Maintenance;

use App\Models\Enums\MaintenanceStatus;
use App\Models\MaintenanceRequest;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Spatie\LaravelPdf\Facades\Pdf;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Tests\Support\MaintenanceActors;
use Tests\Support\RemoteDiskFake;
use Tests\TestCase;

/**
 * TCK-2897 (ADR-0099, amendement du 2026-11-15) — `GET maintenance-requests/{id}/completion-report/pdf` :
 * le rapport de fin d'intervention, GÉNÉRÉ depuis la demande (bien, dates, travaux, notes de résolution,
 * photos avant / après). Lecteurs : le prestataire assigné et le personnel de l'agence du bien. Un
 * prestataire de l'agence non assigné : 403 ; hors de l'agence : 404. Travail non rendu : 404.
 */
class MaintenanceCompletionReportPdfTest extends TestCase
{
    use MaintenanceActors;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake(config('media-library.disk_name'));
    }

    private function closed(array $attributes = []): array
    {
        return $this->maintenanceScenario(MaintenanceStatus::Closed, array_merge([
            'title' => 'Fuite sous l’évier',
            'description' => 'Le siphon goutte.',
            'resolution_notes' => 'Joint du siphon remplacé, essai d’étanchéité concluant.',
            'actual_cost' => 27_500,
            'completed_at' => '2026-11-10 15:00:00',
        ], $attributes));
    }

    public function test_le_prestataire_assigne_recoit_le_rapport_avec_les_notes_et_les_photos(): void
    {
        ['mr' => $mr, 'provider' => $provider] = $this->closed();
        $mr->addMedia(UploadedFile::fake()->image('avant.jpg', 40, 30))->toMediaCollection('before_photos');
        $mr->addMedia(UploadedFile::fake()->image('apres.jpg', 40, 30))->toMediaCollection('completion_photos');

        $pdf = Pdf::fake();
        Sanctum::actingAs($provider);
        $reponse = $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf");

        $reponse->assertOk();
        $this->assertStringStartsWith('application/pdf', (string) $reponse->headers->get('Content-Type'));
        $html = (string) $pdf->html;
        $this->assertStringContainsString('Joint du siphon remplacé', $html);
        $this->assertStringContainsString(e($mr->property->title), $html);
        $this->assertSame(2, substr_count($html, 'src="data:image/'), 'une photo avant, une photo après, en URI data:');
        $this->assertMatchesRegularExpression('/27\D{1,3}500/u', $html);
        $this->assertDoesNotMatchRegularExpression('/27\D{1,3}500[,.]00/u', $html);
    }

    /** Le gabarit se rend pour de vrai (pilote local, sans double), photos `data:` comprises. */
    public function test_le_rapport_se_rend_sous_le_vrai_pilote(): void
    {
        ['mr' => $mr, 'provider' => $provider] = $this->closed(['started_at' => '2026-11-10 09:00:00']);
        $mr->addMedia(UploadedFile::fake()->image('avant.jpg', 40, 30))->toMediaCollection('before_photos');
        $mr->addMedia(UploadedFile::fake()->image('apres.jpg', 40, 30))->toMediaCollection('completion_photos');

        Sanctum::actingAs($provider);
        $reponse = $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf");

        $reponse->assertOk();
        $this->assertStringStartsWith('%PDF', (string) $reponse->getContent());
    }

    /**
     * TCK-3435 (P289.08) — une photo illisible faisait écrire « Aucune photo. », ce qui est faux. Une vignette perdue
     * laisse place à l'original ; sans lui non plus, le groupe garde les autres et dit combien manquent.
     */
    public function test_une_photo_illisible_se_dit_et_ne_devient_pas_aucune_photo(): void
    {
        RemoteDiskFake::install('r2-private');
        ['mr' => $mr, 'provider' => $provider] = $this->closed();
        $avant = $this->photo($mr, 'before_photos');
        Sanctum::actingAs($provider);

        // Le groupe « après » est vide : « Aucune photo. » une fois, et rien ne manque.
        $this->assertRapport($mr, photos: 1, aucune: 1);

        Storage::disk('r2-private')->delete($avant->getPathRelativeToRoot('thumbnail'));
        $this->assertRapport($mr, photos: 1, aucune: 1);

        Storage::disk('r2-private')->delete($avant->getPathRelativeToRoot());
        $this->assertRapport($mr, photos: 0, aucune: 1, manque: "Une photo n'a pas pu être jointe à ce document.");

        $seconde = $this->photo($mr, 'before_photos');
        Storage::disk('r2-private')->delete([$seconde->getPathRelativeToRoot('thumbnail'), $seconde->getPathRelativeToRoot()]);
        $this->photo($mr, 'before_photos');
        $this->photo($mr, 'completion_photos');
        $this->assertRapport($mr, photos: 2, aucune: 0, manque: "2 photos n'ont pas pu être jointes à ce document.");
    }

    /** TCK-3435 — la ligne suit la langue du lecteur, au singulier comme au pluriel. */
    public function test_la_ligne_des_photos_manquantes_suit_la_langue_du_lecteur(): void
    {
        RemoteDiskFake::install('r2-private');
        ['mr' => $mr, 'provider' => $provider] = $this->closed();
        $attendu = [
            'fr' => ["Une photo n'a pas pu être jointe à ce document.", "2 photos n'ont pas pu être jointes à ce document."],
            'en' => ['One photo could not be included in this document.', '2 photos could not be included in this document.'],
            'wo' => ["Une photo n'a pas pu être jointe à ce document.", "2 photos n'ont pas pu être jointes à ce document."],
        ];

        foreach ([0, 1] as $rang) {
            $perdue = $this->photo($mr, 'completion_photos');
            Storage::disk('r2-private')->delete([$perdue->getPathRelativeToRoot('thumbnail'), $perdue->getPathRelativeToRoot()]);
            foreach ($attendu as $langue => $lignes) {
                $provider->forceFill(['preferred_language' => $langue])->save();
                Sanctum::actingAs($provider->fresh());
                $this->assertSame(1, substr_count($this->rapport($mr), $lignes[$rang]), $langue);
            }
        }
    }

    public function test_le_personnel_de_l_agence_du_bien_le_lit(): void
    {
        ['mr' => $mr, 'agency' => $agency] = $this->closed();

        Pdf::fake();
        Sanctum::actingAs($this->agentOf($agency));
        $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf")->assertOk();
    }

    public function test_ac5_un_prestataire_non_assigne_403_et_hors_agence_404(): void
    {
        ['mr' => $mr, 'agency' => $agency, 'tenant' => $tenant] = $this->closed();
        ['agency' => $ailleurs] = $this->maintenanceScenario();

        Pdf::fake();
        Sanctum::actingAs($this->providerFor($agency));
        $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf")->assertForbidden();

        // Le demandeur lit la demande, pas le rapport.
        Sanctum::actingAs($tenant);
        $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf")->assertForbidden();

        Sanctum::actingAs($this->agentOf($ailleurs));
        $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf")->assertNotFound();

        Sanctum::actingAs($this->providerFor($ailleurs));
        $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf")->assertNotFound();

        Sanctum::actingAs(User::factory()->create());
        $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf")->assertNotFound();
    }

    public function test_un_prestataire_dont_la_collaboration_est_finie_ne_le_lit_plus(): void
    {
        ['mr' => $mr, 'provider' => $provider] = $this->closed();
        $provider->serviceProviderProfile->agencyCollaborations()->update(['status' => 'ended']);

        Pdf::fake();
        Sanctum::actingAs($provider->fresh());
        $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf")->assertNotFound();
    }

    public function test_un_travail_non_rendu_n_a_pas_de_rapport(): void
    {
        ['mr' => $mr, 'provider' => $provider] = $this->maintenanceScenario(MaintenanceStatus::InProgress);

        Pdf::fake();
        Sanctum::actingAs($provider);
        $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf")->assertNotFound();

        $mr->forceFill(['status' => MaintenanceStatus::Completed, 'completed_at' => now()])->save();
        $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf")->assertOk();
    }

    private function photo(MaintenanceRequest $mr, string $collection): Media
    {
        $media = $mr->addMedia(UploadedFile::fake()->image('photo.jpg', 900, 600))->toMediaCollection($collection)->refresh();
        $this->assertTrue($media->hasGeneratedConversion('thumbnail'));

        return $media;
    }

    private function rapport(MaintenanceRequest $mr): string
    {
        $pdf = Pdf::fake();
        $this->get("/api/maintenance-requests/{$mr->id}/completion-report/pdf")->assertOk();

        return html_entity_decode((string) $pdf->html, ENT_QUOTES);
    }

    private function assertRapport(MaintenanceRequest $mr, int $photos, int $aucune, ?string $manque = null): void
    {
        $html = $this->rapport($mr);
        $this->assertSame($photos, substr_count($html, 'src="data:image/'));
        $this->assertSame($aucune, substr_count($html, 'Aucune photo.'));
        $this->assertSame($manque === null ? 0 : 1, substr_count($html, 'à ce document.'));
        if ($manque !== null) {
            $this->assertStringContainsString($manque, $html);
        }
    }
}
