<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\KycDossierStatus;
use App\Models\KycDossier;
use App\Services\Kyc\KycWorkflowService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

class KycWorkflowTest extends TestCase
{
    use RefreshDatabase;

    /**
     * TCK-3080 (audit 09, décision 1a) — la vérification d'une agence n'a qu'une porte, la décision KYC :
     * `POST admin/agencies/{id}/verify` et `/unverify` n'existent plus (une route qui reste est une seconde
     * porte, même sans bouton).
     */
    public function test_la_verification_d_une_agence_n_a_qu_une_porte_le_kyc(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['status' => AgencyStatus::Inactive, 'is_verified' => false, 'verified_at' => null]);

        foreach (['verify', 'unverify'] as $geste) {
            $this->postJson("/api/admin/agencies/{$agency->id}/{$geste}")->assertNotFound();
        }
        $this->assertFalse((bool) $agency->fresh()->is_verified);
    }

    /**
     * TCK-3080 (AC1) — le KYC vérifié ne lève pas une suspension (ADR-0048 : `reinstate` est la seule sortie de
     * `suspended`) : l'agence suspendue devient vérifiée et RESTE suspendue ; une agence `inactive` passe `active`.
     */
    public function test_le_kyc_verifie_ne_leve_pas_une_suspension(): void
    {
        $this->actingAsRole('super_admin');
        $suspendue = Agency::factory()->create(['status' => AgencyStatus::Suspended, 'is_verified' => false, 'verified_at' => null]);
        $inactive = Agency::factory()->create(['status' => AgencyStatus::Inactive, 'is_verified' => false, 'verified_at' => null]);

        foreach ([$suspendue, $inactive] as $agence) {
            $dossier = $this->submittedDossierWithDocuments($agence);
            $this->postJson("/api/admin/kyc/{$dossier->id}/verify")->assertOk()->assertJsonPath('data.status', 'verified');
        }

        $suspendue->refresh();
        $this->assertSame(AgencyStatus::Suspended, $suspendue->status);
        $this->assertTrue((bool) $suspendue->is_verified);
        $this->assertNotNull($suspendue->verified_at);

        $inactive->refresh();
        $this->assertSame(AgencyStatus::Active, $inactive->status);
        $this->assertTrue((bool) $inactive->is_verified);
    }

    public function test_super_admin_cannot_verify_kyc_when_required_documents_are_missing(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create();
        $dossier = KycDossier::query()->create([
            'subject_type' => Agency::class,
            'subject_id' => $agency->id,
            'status' => KycDossierStatus::Submitted,
            'submitted_at' => now(),
        ]);

        $this->postJson("/api/admin/kyc/{$dossier->id}/verify")
            ->assertStatus(422)
            // TCK-588 — le message est localisé (`errors.kyc.documents_missing`) et la liste
            // part aussi en paramètre, pour qui veut la rendre lui-même.
            ->assertJsonPath('message', __('errors.kyc.documents_missing', ['missing' => 'rccm, ninea, director_id']))
            ->assertJsonPath('params.missing', ['rccm', 'ninea', 'director_id'])
            ->assertJsonPath('code', KycWorkflowService::CODE_DOCUMENTS_MISSING);
    }

    public function test_agency_admin_can_submit_complete_dossier_and_submission_is_audited(): void
    {
        $agency = Agency::factory()->create();
        $actor = $this->actingAsRole('agency_admin', ['agency' => $agency]);

        foreach (['rccm', 'ninea', 'director_id'] as $type) {
            $this->postJson("/api/agencies/{$agency->id}/kyc/documents", [
                'document_type' => $type,
                'document' => UploadedFile::fake()->create("{$type}.pdf", 10, 'application/pdf'),
                // TCK-601 (AC7) — la pièce du dirigeant porte son échéance.
                'expires_at' => $type === 'director_id' ? now()->addYear()->toDateString() : null,
            ])->assertCreated();
        }

        $response = $this->postJson("/api/agencies/{$agency->id}/kyc/submit")
            ->assertOk()
            ->assertJsonPath('data.status', 'submitted');

        $this->assertTrue(Activity::query()
            ->where('event', 'kyc_submitted')
            ->where('causer_id', $actor->id)
            ->where('subject_id', $response->json('data.id'))
            ->exists());
    }

    public function test_verify_and_reject_transitions_are_audited(): void
    {
        $superAdmin = $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['status' => AgencyStatus::Inactive, 'is_verified' => false]);
        $verifiedDossier = $this->submittedDossierWithDocuments($agency);

        $this->postJson("/api/admin/kyc/{$verifiedDossier->id}/verify")
            ->assertOk()
            ->assertJsonPath('data.status', 'verified');

        $this->assertDatabaseHas('agencies', [
            'id' => $agency->id,
            'status' => AgencyStatus::Active->value,
            'is_verified' => true,
        ]);
        $this->assertTrue(Activity::query()
            ->where('event', 'kyc_verified')
            ->where('causer_id', $superAdmin->id)
            ->where('subject_id', $verifiedDossier->id)
            ->exists());

        $rejectedDossier = $this->submittedDossierWithDocuments(Agency::factory()->create());
        $this->postJson("/api/admin/kyc/{$rejectedDossier->id}/reject", ['reason' => 'Document NINEA illisible'])
            ->assertOk()
            ->assertJsonPath('data.status', 'rejected')
            ->assertJsonPath('data.rejection_reason', 'Document NINEA illisible');

        $this->assertTrue(Activity::query()
            ->where('event', 'kyc_rejected')
            ->where('subject_id', $rejectedDossier->id)
            ->exists());
    }

    public function test_signed_document_url_expires_within_15_minutes_and_is_scoped(): void
    {
        $agency = Agency::factory()->create();
        $owner = $this->actingAsRole('agency_admin', ['agency' => $agency]);

        $response = $this->postJson("/api/agencies/{$agency->id}/kyc/documents", [
            'document_type' => 'rccm',
            'document' => UploadedFile::fake()->create('rccm.pdf', 10, 'application/pdf'),
        ])->assertCreated();

        $document = $response->json('data.documents.0');
        $this->assertNotEmpty($document['signed_url']);
        $this->assertLessThanOrEqual(
            15 * 60,
            now()->diffInSeconds(Carbon::parse($document['expires_at']), false),
        );

        $parts = parse_url($document['signed_url']);
        $uri = ($parts['path'] ?? '').(isset($parts['query']) ? '?'.$parts['query'] : '');

        $this->actingAs($owner);
        $this->get($uri)->assertOk();

        $otherAgency = Agency::factory()->create();
        $this->actingAsRole('agency_admin', ['agency' => $otherAgency]);
        $this->get($uri)->assertForbidden();
    }

    public function test_agency_admin_sees_rejection_reason(): void
    {
        $agency = Agency::factory()->create();
        $dossier = $this->submittedDossierWithDocuments($agency);

        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/kyc/{$dossier->id}/reject", ['reason' => 'RCCM expiré'])->assertOk();

        $this->actingAsRole('agency_admin', ['agency' => $agency]);
        $this->getJson("/api/agencies/{$agency->id}/kyc")
            ->assertOk()
            ->assertJsonPath('data.status', 'rejected')
            ->assertJsonPath('data.rejection_reason', 'RCCM expiré');
    }

    public function test_kyc_queue_filters_agency_submissions_and_sorts_oldest_first(): void
    {
        $this->actingAsRole('super_admin');
        $newer = $this->submittedDossierWithDocuments(Agency::factory()->create(), now()->subHour());
        $older = $this->submittedDossierWithDocuments(Agency::factory()->create(), now()->subHours(3));
        KycDossier::query()->create([
            'subject_type' => Agency::class,
            'subject_id' => Agency::factory()->create()->id,
            'status' => KycDossierStatus::Pending,
        ]);

        $this->getJson('/api/admin/kyc?filter[status]=submitted&filter[subject_type]=Agency&per_page=10')
            ->assertOk()
            ->assertJsonPath('data.0.id', $older->id)
            ->assertJsonPath('data.1.id', $newer->id)
            ->assertJsonPath('meta.total', 2);
    }

    /**
     * TCK-362 — la file doit porter le NOM de l'agence, pas seulement sa clé.
     *
     * L'écran `/super-admin/kyc` affichait « Agence #12 » faute d'autre chose à afficher :
     * `KycController::index` chargeait `subject` depuis toujours, et `KycDossierResource` ne
     * l'émettait pas. Le test porte donc sur la SORTIE — un nom lisible dans la charge utile —
     * et non sur le `->with()` du contrôleur, qui était déjà juste et ne prouvait rien.
     */
    public function test_kyc_queue_exposes_the_agency_name_without_a_query_per_row(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['name' => 'Dakar Immo Sarl']);
        $dossier = $this->submittedDossierWithDocuments($agency);

        /*
         * On ne compte PAS toutes les requêtes : `KycDossierResource` appelle `getMedia()` par
         * dossier, ce qui est un `N+1` de médias — réel, mais hors du périmètre de ce ticket, et
         * un compteur global le confondrait avec celui qu'on ferme ici. On ne compte donc que les
         * requêtes qui touchent `agencies` : c'est exactement la propriété que le ticket demande.
         */
        $requetesAgences = 0;
        DB::listen(function ($requete) use (&$requetesAgences): void {
            if (str_contains($requete->sql, 'agencies')) {
                $requetesAgences++;
            }
        });

        $this->getJson('/api/admin/kyc?filter[status]=submitted&filter[subject_type]=Agency&per_page=10')
            ->assertOk()
            ->assertJsonPath('data.0.id', $dossier->id)
            ->assertJsonPath('data.0.subject.id', $agency->id)
            ->assertJsonPath('data.0.subject.type', 'Agency')
            ->assertJsonPath('data.0.subject.name', 'Dakar Immo Sarl')
            // TCK-3080 — la ligne dit depuis quand le dossier attend et combien des pièces exigées il porte.
            ->assertJsonPath('data.0.waiting_since', $dossier->submitted_at->utc()->format(DATE_ATOM))
            ->assertJsonPath('data.0.documents_count', 3)
            ->assertJsonPath('data.0.documents_required', 3)
            ->assertJsonPath('meta.counts.submitted', 1);

        // UNE seule requête sur `agencies` pour un dossier — le `morphTo` groupé.
        $this->assertSame(1, $requetesAgences);

        $this->submittedDossierWithDocuments(Agency::factory()->create());
        $this->submittedDossierWithDocuments(Agency::factory()->create());

        $requetesAgences = 0;
        $this->getJson('/api/admin/kyc?filter[status]=submitted&filter[subject_type]=Agency&per_page=10')
            ->assertOk()
            ->assertJsonCount(3, 'data');

        // Toujours UNE, pour trois dossiers : trois auraient trahi la lecture ligne à ligne.
        $this->assertSame(1, $requetesAgences);
    }

    /**
     * TCK-362 (revue) — le refus de transition porte un CODE, pas seulement de la prose anglaise.
     *
     * Ce test est la moitié SERVEUR d'un correctif dont l'autre moitié est dans `kyc-queue.tsx` :
     * le panneau de décision nomme le cas sur `code === 'kyc.not_transitionable'` et affiche un
     * libellé français. Sans ce code, il n'a que `message` — et `messageErreurApi` préfère la
     * prose serveur, qui est ici de l'anglais codé en dur. Les deux moitiés doivent bouger
     * ensemble ; celle-ci empêche le code de disparaître sans que rien ne rougisse.
     *
     * TCK-588 — le `message` n'est plus de l'anglais codé en dur : il est localisé
     * (`errors.kyc.not_transitionable`).
     */
    public function test_a_second_decision_is_refused_with_a_stable_code(): void
    {
        $this->actingAsRole('super_admin');
        $dossier = $this->submittedDossierWithDocuments(Agency::factory()->create());

        $this->postJson("/api/admin/kyc/{$dossier->id}/verify")->assertOk();

        $this->postJson("/api/admin/kyc/{$dossier->id}/verify")
            ->assertStatus(422)
            ->assertJsonPath('message', __('errors.kyc.not_transitionable'))
            ->assertJsonPath('code', KycWorkflowService::CODE_NOT_TRANSITIONABLE);

        // Le rejet APRÈS vérification passe par le même garde-fou, et doit dire la même chose.
        $this->postJson("/api/admin/kyc/{$dossier->id}/reject", ['reason' => 'Trop tard, vraiment'])
            ->assertStatus(422)
            ->assertJsonPath('code', KycWorkflowService::CODE_NOT_TRANSITIONABLE);
    }

    /**
     * TCK-362 (revue) — le sujet est émis sur les CINQ chemins, pas seulement sur la file.
     *
     * `KycDossierResource` émet `subject` sous `whenLoaded`. Les deux routes servies par
     * `dossierForAgency()` ne chargeaient pas la relation : le champ était absent **sans erreur**,
     * et l'`include=subject,reviewer` que `fetchAdminAgencyKyc` envoie n'y produisait rien. Un
     * `include` ignoré en silence ne casse personne aujourd'hui — il casse le prochain appelant,
     * qui cherchera le défaut côté front parce que la réponse est un 200 bien formé.
     *
     * Le test porte sur les DEUX routes : elles partagent la méthode de service, et c'est
     * justement pour ça qu'elles avaient le même trou.
     */
    public function test_agency_scoped_kyc_routes_expose_the_subject(): void
    {
        $agency = Agency::factory()->create(['name' => 'Thies Habitat']);
        $this->submittedDossierWithDocuments($agency);

        $this->actingAsRole('super_admin');
        $this->getJson("/api/admin/agencies/{$agency->id}/kyc")
            ->assertOk()
            ->assertJsonPath('data.subject.id', $agency->id)
            ->assertJsonPath('data.subject.type', 'Agency')
            ->assertJsonPath('data.subject.name', 'Thies Habitat');

        $this->actingAsRole('agency_admin', ['agency' => $agency]);
        $this->getJson("/api/agencies/{$agency->id}/kyc")
            ->assertOk()
            ->assertJsonPath('data.subject.name', 'Thies Habitat');
    }

    /**
     * TCK-3172 (P254.01) — lire le dossier d'une agence qui n'en a pas ne le crée pas : même forme, `id`
     * nul, aucune consultation journalisée, et l'agence n'entre pas dans « À compléter ». Il naît au
     * premier envoi de pièce.
     */
    public function test_lire_le_dossier_d_une_agence_sans_dossier_n_ecrit_rien(): void
    {
        $agency = Agency::factory()->create(['name' => 'Thies Habitat']);
        $temoin = Agency::factory()->create();
        KycDossier::query()->create(['subject_type' => Agency::class, 'subject_id' => $temoin->id, 'status' => KycDossierStatus::Pending]);

        $this->actingAsRole('super_admin');
        $forme = array_keys($this->getJson("/api/admin/agencies/{$temoin->id}/kyc")->assertOk()->json('data'));
        $activites = Activity::query()->count();
        $console = $this->getJson("/api/admin/agencies/{$agency->id}/kyc")
            ->assertOk()
            ->assertJsonPath('data.id', null)
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.subject_type', 'Agency')
            ->assertJsonPath('data.subject_id', $agency->id)
            ->assertJsonPath('data.subject.name', 'Thies Habitat')
            ->assertJsonPath('data.metadata', [])
            ->assertJsonPath('data.documents', []);
        $this->assertSame($forme, array_keys($console->json('data')));
        $this->assertSame($activites, Activity::query()->count());
        $this->getJson('/api/admin/kyc')->assertOk()->assertJsonPath('meta.counts.pending', 1);

        $this->actingAsRole('agency_admin', ['agency' => $agency]);
        $activites = Activity::query()->count();
        $this->getJson("/api/agencies/{$agency->id}/kyc")->assertOk()->assertJsonPath('data.id', null)->assertJsonPath('data.status', 'pending');
        $this->assertSame($activites, Activity::query()->count());
        $this->assertFalse(KycDossier::query()->where('subject_id', $agency->id)->exists());

        $id = $this->post("/api/agencies/{$agency->id}/kyc/documents", [
            'document_type' => 'rccm',
            'document' => UploadedFile::fake()->create('rccm.pdf', 20, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertCreated()->json('data.id');
        $this->assertSame($id, KycDossier::query()->where('subject_id', $agency->id)->sole()->id);
        $this->getJson("/api/agencies/{$agency->id}/kyc")->assertOk()->assertJsonPath('data.id', $id);

        $this->actingAsRole('super_admin');
        $this->getJson('/api/admin/kyc')->assertOk()->assertJsonPath('meta.counts.pending', 2);
    }

    /**
     * P375.01 (TCK-4075) — « Soumettre » deux fois : le dossier garde sa place dans la file, et la plateforme n'est
     * prévenue qu'une fois.
     */
    public function test_un_second_envoi_ne_change_ni_la_date_ni_les_avis(): void
    {
        $agency = Agency::factory()->create();
        $dossier = $this->submittedDossierWithDocuments($agency, now()->subDays(3)->startOfSecond());
        $this->actingAsRole('super_admin');
        $this->actingAsRole('agency_admin', ['agency' => $agency]);
        Notification::fake();

        $this->postJson("/api/agencies/{$agency->id}/kyc/submit")->assertOk()->assertJsonPath('data.status', 'submitted');

        $this->assertTrue($dossier->submitted_at->equalTo($dossier->fresh()->submitted_at));
        Notification::assertNothingSent();
        $this->assertSame(0, Activity::query()->where('event', 'kyc_submitted')->where('subject_id', $dossier->id)->count());
    }

    private function submittedDossierWithDocuments(Agency $agency, mixed $submittedAt = null): KycDossier
    {
        $dossier = KycDossier::query()->create([
            'subject_type' => Agency::class,
            'subject_id' => $agency->id,
            'status' => KycDossierStatus::Submitted,
            'submitted_at' => $submittedAt ?? now(),
        ]);

        foreach (['rccm', 'ninea', 'director_id'] as $type) {
            $file = UploadedFile::fake()->create("{$type}.pdf", 10, 'application/pdf');
            $dossier->addMedia($file)
                ->usingFileName("{$type}.pdf")
                ->withCustomProperties(['document_type' => $type])
                ->toMediaCollection('documents');
        }

        return $dossier->refresh();
    }
}
