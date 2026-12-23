<?php

namespace Tests\Feature\Privacy;

use App\Jobs\Privacy\ProcessDataExport;
use App\Models\AccountDeletionRequest;
use App\Models\Activity;
use App\Models\DataExport;
use App\Models\Enums\DataExportStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use App\Models\PrivacyRequest;
use App\Models\User;
use Carbon\CarbonInterface;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Queue;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\ApiTestCase;
use Tests\Support\DisqueEnPanne;

/**
 * TCK-601 (AC18, ADR-0044 §4) — le registre des demandes de droits : alimenté par l'application
 * (export → portabilité, effacement → effacement, annulation → retirée, jamais effacée), saisi à la
 * main par le super-admin, exportable ; fermé à tout autre lecteur.
 */
class PrivacyRequestRegistryTest extends ApiTestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->freezeSecond();
        config(['privacy.rights_request_deadline_days' => 30]);
    }

    public function test_une_demande_d_export_par_l_utilisateur_ouvre_une_portabilite(): void
    {
        Queue::fake([ProcessDataExport::class]);
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $this->postJson('/api/me/data-exports')->assertStatus(202);

        $entry = PrivacyRequest::query()->sole();
        $this->assertSame('portability', $entry->type->value);
        $this->assertSame($user->id, $entry->user_id);
        $this->assertTrue($entry->due_at->equalTo(now()->addDays(30)));
        $this->assertSame('in_progress', $entry->status->value);

        // L'export prêt répond à la demande.
        DataExport::query()->findOrFail($entry->data_export_id)->update(['status' => DataExportStatus::Ready]);
        $this->assertSame('answered', $entry->fresh()->status->value);
        $this->assertNotNull($entry->fresh()->answered_at);
    }

    public function test_un_export_lance_par_la_plateforme_n_ouvre_pas_de_seconde_demande(): void
    {
        Queue::fake([ProcessDataExport::class]);
        $user = User::factory()->create();
        $this->apiActingAsRole('super_admin');

        $this->apiPost("/api/admin/users/{$user->id}/data-exports", ['reason' => 'legal_request'])->assertStatus(202);

        $this->assertSame(0, PrivacyRequest::query()->count());
    }

    public function test_annuler_un_effacement_retire_l_entree_sans_l_effacer(): void
    {
        Notification::fake();
        $user = User::factory()->create(['password' => bcrypt('correct-horse')]);
        Sanctum::actingAs($user);

        $this->postJson('/api/auth/me/deletion-request', ['password' => 'correct-horse', 'reason_code' => 'privacy'])->assertStatus(202);
        $entry = PrivacyRequest::query()->sole();
        $this->assertSame('erasure', $entry->type->value);
        $this->assertNotNull($entry->account_deletion_request_id);
        $this->assertTrue($entry->due_at->equalTo(now()->addDays(30)));

        $this->deleteJson('/api/auth/me/deletion-request')->assertStatus(204);

        $this->assertSame(0, AccountDeletionRequest::query()->count());
        $entry = PrivacyRequest::query()->sole();
        $this->assertSame('withdrawn', $entry->status->value);
        $this->assertNull($entry->account_deletion_request_id);
    }

    public function test_une_demande_saisie_a_la_main_repondue_avec_preuve_figure_dans_l_export(): void
    {
        Storage::fake();
        $admin = $this->apiActingAsRole('super_admin');

        $created = $this->apiPost('/api/admin/privacy-requests', [
            'type' => 'access',
            'channel' => 'email',
            'requester_name' => 'Awa Témoin',
            'requester_contact' => 'awa@example.test',
            'received_at' => now()->subDays(40)->toDateString(),
        ])->assertCreated()
            ->assertJsonPath('data.status', 'received')
            ->assertJsonPath('data.is_overdue', true);
        $id = $created->json('data.id');
        $this->assertSame(now()->subDays(40)->startOfDay()->addDays(30)->toIso8601String(), PrivacyRequest::query()->findOrFail($id)->due_at->toIso8601String());

        // La liste se lit par échéance, et le retard se filtre.
        $this->apiGet('/api/admin/privacy-requests?filter[overdue]=1')->assertOk()->assertJsonPath('data.0.id', $id);

        $this->post("/api/admin/privacy-requests/{$id}", [
            '_method' => 'PATCH',
            'status' => 'answered',
            'response_summary' => 'Copie des données envoyée.',
            'proof' => UploadedFile::fake()->create('reponse.pdf', 20, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertOk()
            ->assertJsonPath('data.status', 'answered')
            ->assertJsonPath('data.is_overdue', false)
            ->assertJsonPath('data.proof.file_name', 'reponse.pdf')
            ->assertJsonPath('data.handled_by.id', $admin->id);

        // Une demande close ne se rouvre pas.
        $this->apiPatch("/api/admin/privacy-requests/{$id}", ['status' => 'in_progress'])
            ->assertStatus(422)->assertJsonPath('code', 'privacy.request_closed');

        $csv = $this->get('/api/admin/privacy-requests/export')->assertOk()->streamedContent();
        $this->assertStringContainsString('Awa Témoin', $csv);
        $this->assertStringContainsString('answered', $csv);
        $this->assertStringContainsString('reponse.pdf', $csv);

        // Le journal `Privacy` ne porte ni le nom ni le contact du demandeur.
        $journal = Activity::query()->where('log_name', PrivacyRequest::LOG_NAME)->get()->toJson();
        $this->assertStringNotContainsString('Awa', $journal);
        $this->assertStringNotContainsString('awa@example.test', $journal);
    }

    public function test_une_preuve_html_est_refusee(): void
    {
        Storage::fake();
        $this->apiActingAsRole('super_admin');
        $entry = PrivacyRequest::query()->create(['type' => 'access', 'channel' => 'email', 'requester_name' => 'X', 'received_at' => now()]);

        $this->post("/api/admin/privacy-requests/{$entry->id}", [
            '_method' => 'PATCH',
            'proof' => UploadedFile::fake()->createWithContent('reponse.html', '<script>alert(1)</script>'),
        ], ['Accept' => 'application/json'])->assertStatus(422)->assertJsonValidationErrors('proof');
    }

    public function test_tout_non_super_admin_est_refuse(): void
    {
        $entry = PrivacyRequest::query()->create(['type' => 'access', 'channel' => 'email', 'requester_name' => 'X', 'received_at' => now()]);

        foreach (['agency_admin', 'agent', 'owner'] as $role) {
            $this->apiActingAsRole($role);
            $this->apiGet('/api/admin/privacy-requests')->assertForbidden();
            $this->apiPost('/api/admin/privacy-requests', ['type' => 'access', 'channel' => 'email', 'requester_name' => 'X'])->assertForbidden();
            $this->apiPatch("/api/admin/privacy-requests/{$entry->id}", ['status' => 'rejected'])->assertForbidden();
            $this->apiGet('/api/admin/privacy-requests/export')->assertForbidden();
        }

        $this->assertSame('received', $entry->fresh()->status->value);
    }

    /** verif-601 m3 — un nom saisi qui commence par `=` ne s'exécute pas dans le tableur du super-admin. */
    public function test_une_formule_saisie_est_neutralisee_dans_l_export(): void
    {
        $this->apiActingAsRole('super_admin');
        PrivacyRequest::query()->create([
            'type' => 'access', 'channel' => 'email', 'received_at' => now(),
            'requester_name' => '=HYPERLINK("http://p5.invalid","x")', 'requester_contact' => '@contact',
        ]);

        $csv = $this->get('/api/admin/privacy-requests/export')->assertOk()->streamedContent();

        $this->assertStringContainsString('"\'=HYPERLINK(""http://p5.invalid"",""x"")"', $csv);
        $this->assertStringContainsString("'@contact", $csv);
        $this->assertDoesNotMatchRegularExpression('/(^|,)"?=HYPERLINK/m', $csv);
    }

    /** TCK-2743 (lot 3) — la réception d'une demande, reçue avec décalage : l'instant désigné. */
    public function test_received_at_recu_avec_decalage_est_l_instant_designe(): void
    {
        $this->travelTo('2026-11-12 10:00:00');
        $this->apiActingAsRole('super_admin');

        $id = $this->apiPost('/api/admin/privacy-requests', [
            'type' => 'access',
            'channel' => 'email',
            'requester_name' => 'Awa Témoin',
            'requester_contact' => 'awa@example.test',
            'received_at' => '2026-11-10T18:00:00+02:00',
        ])->assertCreated()->json('data.id');

        $this->assertSame('2026-11-10 16:00:00', PrivacyRequest::query()->findOrFail($id)->getRawOriginal('received_at'));
    }

    /** TCK-3081 (AC7) — `days_left` signé, `filter[due_within]` (retards compris), compteurs et délai. */
    public function test_l_echeance_se_lit_en_jours_et_due_within_rend_les_proches_et_les_retards(): void
    {
        $this->travelTo('2026-12-03 10:00:00');
        $this->apiActingAsRole('super_admin');
        $proche = $this->demande(now()->subDays(26)); // échéance J+4
        $retard = $this->demande(now()->subDays(32)); // J-2
        $loin = $this->demande(now()->subDays(18));   // J+12
        $close = $this->demande(now()->subDays(29), ['status' => 'answered']);

        $tout = collect($this->apiGet('/api/admin/privacy-requests')->assertOk()->json('data'))->keyBy('id');
        $this->assertSame(4, $tout[$proche->id]['days_left']);
        $this->assertSame(-2, $tout[$retard->id]['days_left']);
        $this->assertSame(12, $tout[$loin->id]['days_left']);

        $reponse = $this->apiGet('/api/admin/privacy-requests?filter[due_within]=7')->assertOk();
        $this->assertEqualsCanonicalizing([$proche->id, $retard->id], array_column($reponse->json('data'), 'id'));
        $this->assertNotContains($close->id, array_column($reponse->json('data'), 'id'));
        $reponse->assertJsonPath('meta.counts', ['open' => 3, 'urgent_7' => 2, 'overdue' => 1])
            ->assertJsonPath('meta.deadline_days', 30);
    }

    /** TCK-3081 (AC7) — une demande d'effacement rend son échéance d'exécution et les obligations qui la retiennent. */
    public function test_une_demande_d_effacement_rend_son_execution_et_ses_obligations(): void
    {
        Notification::fake();
        $bail = Lease::factory()->create(['status' => LeaseStatus::Active]);
        $bailleur = User::query()->findOrFail($bail->landlord_id);
        $effacement = AccountDeletionRequest::factory()->create(['user_id' => $bailleur->id]);
        $this->apiActingAsRole('super_admin');

        $ligne = collect($this->apiGet('/api/admin/privacy-requests')->assertOk()->json('data'))->sole();

        $this->assertSame('erasure', $ligne['type']);
        $this->assertNotNull($ligne['erasure']['scheduled_for']);
        $this->assertSame($ligne['erasure']['scheduled_for'], $ligne['erasure']['cancellable_until']);
        $this->assertSame(1, $ligne['erasure']['obligations']['open_leases']);
        $this->assertSame($bailleur->id, $ligne['user']['id']);
        $this->assertNotEmpty($ligne['user']['who']);
        $this->assertTrue($effacement->is(AccountDeletionRequest::query()->sole()));

        // La réponse d'une mise à jour sert la même ligne : les obligations sont lues, jamais supposées nulles.
        $this->apiPatch("/api/admin/privacy-requests/{$ligne['id']}", ['response_summary' => 'Bail en cours signalé.'])
            ->assertOk()
            ->assertJsonPath('data.erasure.obligations.open_leases', 1)
            ->assertJsonPath('data.user.id', $bailleur->id);
    }

    /** TCK-3081 — l'export préparé depuis une demande s'y relie, et la répond quand il est prêt. */
    public function test_l_export_prepare_depuis_une_demande_s_y_relie_et_la_repond(): void
    {
        Queue::fake([ProcessDataExport::class]);
        $user = User::factory()->create();
        $demande = $this->demande(now(), ['user_id' => $user->id, 'type' => 'access']);
        $this->apiActingAsRole('super_admin');

        $this->apiPost("/api/admin/users/{$user->id}/data-exports", ['reason' => 'legal_request', 'privacy_request_id' => $demande->id])
            ->assertStatus(202);

        $export = DataExport::query()->sole();
        $this->assertSame($export->id, $demande->fresh()->data_export_id);
        $this->assertSame(1, PrivacyRequest::query()->count());
        $export->update(['status' => DataExportStatus::Ready]);
        $this->assertSame('answered', $demande->fresh()->status->value);

        $journal = $this->apiGet("/api/admin/privacy-requests/{$demande->id}/activity")->assertOk()->json('data');
        $this->assertContains('super_admin_data_export_requested', array_column($journal, 'event'));
        $this->assertSame('privacy_request', collect($journal)->firstWhere('subject.type', 'privacy_request')['subject']['type']);
        $this->assertStringNotContainsString((string) $demande->requester_name, json_encode(array_column($journal, 'subject')));
    }

    /** TCK-3081 — une demande close, d'un autre compte ou d'un autre type ne reçoit pas l'export. */
    public function test_une_demande_non_liable_refuse_l_export_sans_rien_creer(): void
    {
        Queue::fake([ProcessDataExport::class]);
        $user = User::factory()->create();
        $autre = $this->demande(now(), ['user_id' => User::factory()->create()->id, 'type' => 'access']);
        $close = $this->demande(now(), ['user_id' => $user->id, 'type' => 'access', 'status' => 'answered']);
        $rectif = $this->demande(now(), ['user_id' => $user->id, 'type' => 'rectification']);
        $this->apiActingAsRole('super_admin');

        foreach ([$autre, $close, $rectif] as $demande) {
            $this->apiPost("/api/admin/users/{$user->id}/data-exports", ['reason' => 'legal_request', 'privacy_request_id' => $demande->id])
                ->assertStatus(422)->assertJsonPath('code', 'privacy_request.not_linkable');
        }
        $this->assertSame(0, DataExport::query()->count());
    }

    /** TCK-3089 — « Rattacher un compte » : une demande sans compte se rattache ; une demande rattachée n'en change pas. */
    public function test_une_demande_sans_compte_se_rattache_et_n_en_change_plus(): void
    {
        $awa = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Ndiaye']);
        $demande = $this->demande(now());
        $this->apiActingAsRole('super_admin');

        $this->apiPatch("/api/admin/privacy-requests/{$demande->id}", ['user_id' => $awa->id])
            ->assertOk()->assertJsonPath('data.user.id', $awa->id)->assertJsonPath('data.user.name', 'Awa Ndiaye');

        $this->apiPatch("/api/admin/privacy-requests/{$demande->id}", ['user_id' => User::factory()->create()->id])
            ->assertStatus(422)->assertJsonPath('code', 'privacy.request_already_linked');
        $this->assertSame($awa->id, $demande->fresh()->user_id);
    }

    /** @param  array<string, mixed>  $attributs */
    private function demande(CarbonInterface $recueLe, array $attributs = []): PrivacyRequest
    {
        return PrivacyRequest::query()->create($attributs + [
            'type' => 'access', 'channel' => 'email', 'received_at' => $recueLe,
            'requester_name' => 'Awa Témoin', 'requester_contact' => 'awa@example.test',
        ]);
    }

    /** TCK-3264 (P272.08) — la demande était close et sa preuve citée dans l'export, sans fichier. */
    public function test_une_preuve_non_enregistree_laisse_la_demande_ouverte(): void
    {
        $this->apiActingAsRole('super_admin');
        $entry = PrivacyRequest::query()->create(['type' => 'access', 'channel' => 'email', 'requester_name' => 'X', 'received_at' => now()]);

        DisqueEnPanne::prive();
        $this->post("/api/admin/privacy-requests/{$entry->id}", [
            '_method' => 'PATCH',
            'status' => 'answered',
            'response_summary' => 'Données transmises.',
            'proof' => UploadedFile::fake()->create('reponse.pdf', 10, 'application/pdf'),
        ], ['Accept' => 'application/json'])->assertServerError();

        $entry = $entry->fresh();
        $this->assertSame('received', $entry->status->value);
        $this->assertNull($entry->answered_at);
        $this->assertDatabaseCount('media', 0);
        $this->assertStringNotContainsString('reponse.pdf', $this->get('/api/admin/privacy-requests/export')->assertOk()->streamedContent());
    }
}
