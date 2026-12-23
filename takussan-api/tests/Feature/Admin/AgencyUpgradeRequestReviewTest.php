<?php

namespace Tests\Feature\Admin;

use App\Events\AgencyUpgradeApproved;
use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\AgencyUpgradeRequest;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\AgencyUpgradeRequestStatus;
use App\Models\Enums\KycDossierStatus;
use App\Models\KycDossier;
use App\Models\PlatformPayout;
use App\Models\User;
use App\Notifications\AgencyUpgradeApprovedNotification;
use App\Notifications\AgencyUpgradeKycReminderNotification;
use App\Notifications\AgencyUpgradeRejectedNotification;
use App\Services\Kyc\KycWorkflowService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\PlanDuPassage;
use Tests\TestCase;

/**
 * TCK-268 — super-admin upgrade-review console.
 *
 * Covers list/detail visibility (cross-agency), approve / reject lifecycle,
 * 422 guards on already-decided requests, validation of the rejection
 * comment, AgencyUpgradeApproved event dispatch, submitter notifications,
 * and activity log entries.
 */
class AgencyUpgradeRequestReviewTest extends TestCase
{
    use PlanDuPassage;
    use RefreshDatabase;

    private function asSuperAdmin(): User
    {
        return $this->actingAsRole('super_admin');
    }

    /**
     * TCK-1003 (P49.02) — la demande ne s'approuve que si le dossier KYC de l'agence est vérifié :
     * l'aide le pose par défaut, pour que chaque test ne dise que ce qu'il garde.
     */
    private function pendingRequest(?Agency $agency = null, ?User $submitter = null, bool $kycVerified = true): AgencyUpgradeRequest
    {
        $agency ??= Agency::factory()->create(['kind' => AgencyKind::Individual]);
        $submitter ??= User::factory()->create();
        if ($kycVerified) {
            KycDossier::query()->firstOrCreate(
                ['subject_type' => Agency::class, 'subject_id' => $agency->id],
                ['status' => KycDossierStatus::Verified, 'metadata' => []],
            );
        }

        return AgencyUpgradeRequest::factory()->pending()->create([
            'agency_id' => $agency->id,
            'submitted_by' => $submitter->id,
        ]);
    }

    public function test_super_admin_lists_requests_across_agencies(): void
    {
        $this->asSuperAdmin();
        $this->pendingRequest();
        $this->pendingRequest();
        $this->pendingRequest();

        $response = $this->getJson('/api/admin/agency-upgrade-requests');

        $response->assertStatus(200)
            ->assertJsonCount(3, 'data')
            ->assertJsonStructure(['data' => [['id', 'agency_id', 'status']], 'meta']);

        // Distinct agencies → no per-tenant scoping.
        $agencyIds = collect($response->json('data'))->pluck('agency_id')->unique();
        $this->assertCount(3, $agencyIds);
    }

    /**
     * TCK-3080 (AC8) — la file nomme le demandeur (jamais un identifiant seul) et dit l'état KYC de l'agence ; une
     * demande tranchée n'attend plus (`waiting_days: null`) ; `filter[kyc_state]` filtre, une valeur inconnue → 422.
     */
    public function test_la_file_des_passages_est_nommee_et_decidable(): void
    {
        $this->asSuperAdmin();
        $awa = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Ndiaye']);
        $sansKyc = $this->pendingRequest(submitter: $awa, kycVerified: false);
        $sansKyc->forceFill(['submitted_at' => now()->subDays(4)])->save();
        $tranchee = AgencyUpgradeRequest::factory()->approved()->create();

        $reponse = $this->getJson('/api/admin/agency-upgrade-requests?per_page=50')->assertOk()
            ->assertJsonPath('meta.counts', ['pending' => 1, 'decided' => 1]);
        $lignes = collect($reponse->json('data'))->keyBy('id');
        $this->assertSame('Awa Ndiaye', $lignes[$sansKyc->id]['submitter']['name']);
        $this->assertSame('missing', $lignes[$sansKyc->id]['kyc_state']);
        $this->assertSame(4, $lignes[$sansKyc->id]['waiting_days']);
        $this->assertSame($sansKyc->agency_id, $lignes[$sansKyc->id]['agency']['id']);
        $this->assertNull($lignes[$tranchee->id]['waiting_days']);

        $this->assertSame([$sansKyc->id], array_column($this->getJson('/api/admin/agency-upgrade-requests?filter[kyc_state]=missing&filter[status]=pending')->json('data'), 'id'));
        $this->getJson('/api/admin/agency-upgrade-requests?filter[kyc_state]=unguard')->assertStatus(422);
    }

    /**
     * TCK-3080 (AC8) — `show.offer` est l'offre que l'approbation pose (même résolution) : approuver, puis comparer au
     * plan de l'abonnement créé. Le demandeur s'y lit avec son téléphone.
     */
    public function test_l_offre_affichee_est_celle_que_l_approbation_pose(): void
    {
        $this->asSuperAdmin();
        $demandeur = User::factory()->create(['phone' => '+221770001122']);
        $demande = $this->pendingRequest(submitter: $demandeur);

        $offre = $this->getJson("/api/admin/agency-upgrade-requests/{$demande->id}")->assertOk()
            ->assertJsonPath('data.submitter.phone', '+221770001122')
            ->assertJsonPath('data.offer.currency', 'XOF')
            ->assertJsonPath('data.offer.starts', 'on_approval')
            ->assertJsonPath('data.last_kyc_reminder_at', null)
            ->json('data.offer');

        $this->postJson("/api/admin/agency-upgrade-requests/{$demande->id}/approve", ['comment' => 'Statuts vérifiés.'])->assertOk();
        $abonnement = AgencySubscription::query()->where('agency_id', $demande->agency_id)->whereNull('ended_at')->sole();
        $this->assertSame((string) $abonnement->plan->monthly_price_xof, $offre['monthly_amount']);
        $this->assertSame($abonnement->plan->code, $offre['plan']['code']);
    }

    /**
     * TCK-3080 (AC8) — « Relancer pour le KYC » : notifie le demandeur, journalise, rend la date ; refusé sur un KYC
     * vérifié, sur une demande tranchée, et sous 24 h de la précédente.
     */
    public function test_relancer_pour_le_kyc(): void
    {
        // L'instant attendu est comparé à la seconde près : l'horloge ne doit pas avancer entre l'appel et l'assertion.
        $this->freezeSecond();
        Notification::fake();
        $operateur = $this->asSuperAdmin();
        $demandeur = User::factory()->create();
        $demande = $this->pendingRequest(submitter: $demandeur, kycVerified: false);

        $this->postJson("/api/admin/agency-upgrade-requests/{$demande->id}/remind-kyc")->assertOk()
            ->assertJsonPath('data.last_kyc_reminder_at', now()->utc()->format(DATE_ATOM));
        Notification::assertSentTo($demandeur, AgencyUpgradeKycReminderNotification::class);
        $this->assertSame($operateur->id, (int) Activity::query()->where('event', 'super_admin_upgrade_kyc_reminded')->sole()->causer_id);

        $this->travel(2)->hours();
        $this->postJson("/api/admin/agency-upgrade-requests/{$demande->id}/remind-kyc")->assertStatus(422)->assertJsonPath('code', 'agency_upgrade.remind_too_soon');

        $verifiee = $this->pendingRequest();
        $this->postJson("/api/admin/agency-upgrade-requests/{$verifiee->id}/remind-kyc")->assertStatus(422)->assertJsonPath('code', 'agency_upgrade.kyc_already_verified');
        $tranchee = AgencyUpgradeRequest::factory()->rejected()->create();
        $this->postJson("/api/admin/agency-upgrade-requests/{$tranchee->id}/remind-kyc")->assertStatus(422)->assertJsonPath('code', 'agency_upgrade.not_pending');
        Notification::assertSentToTimes($demandeur, AgencyUpgradeKycReminderNotification::class, 1);
    }

    public function test_super_admin_can_view_request_detail_with_counts(): void
    {
        $this->asSuperAdmin();
        $request = $this->pendingRequest();

        // Add a historical (already-rejected) request on the same agency to
        // exercise the `other_requests` count.
        AgencyUpgradeRequest::factory()->rejected()->create([
            'agency_id' => $request->agency_id,
        ]);

        $response = $this->getJson("/api/admin/agency-upgrade-requests/{$request->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $request->id)
            ->assertJsonPath('data.agency.id', $request->agency_id)
            ->assertJsonPath('data.counts.other_requests', 1)
            ->assertJsonPath('data.counts.properties', 0);
    }

    public function test_super_admin_approves_pending_request_dispatches_event_and_notifies(): void
    {
        Event::fake([AgencyUpgradeApproved::class]);
        Notification::fake();

        $reviewer = $this->asSuperAdmin();
        $submitter = User::factory()->create();
        $request = $this->pendingRequest(submitter: $submitter);

        $response = $this->postJson("/api/admin/agency-upgrade-requests/{$request->id}/approve", [
            'comment' => 'Looks legit, statuts vérifiés.',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.status', AgencyUpgradeRequestStatus::Approved->value)
            ->assertJsonPath('data.review_comment', 'Looks legit, statuts vérifiés.');

        $fresh = $request->fresh();
        $this->assertSame(AgencyUpgradeRequestStatus::Approved, $fresh->status);
        $this->assertSame($reviewer->id, (int) $fresh->reviewed_by);
        $this->assertNotNull($fresh->reviewed_at);

        Event::assertDispatched(
            AgencyUpgradeApproved::class,
            fn (AgencyUpgradeApproved $event) => $event->upgradeRequest->id === $request->id,
        );
        Notification::assertSentTo($submitter, AgencyUpgradeApprovedNotification::class);
    }

    public function test_super_admin_rejects_pending_request_with_comment_notifies(): void
    {
        Notification::fake();

        $reviewer = $this->asSuperAdmin();
        $submitter = User::factory()->create();
        $request = $this->pendingRequest(submitter: $submitter);

        $response = $this->postJson("/api/admin/agency-upgrade-requests/{$request->id}/reject", [
            'comment' => 'Documents légaux incomplets — RC manquant.',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('data.status', AgencyUpgradeRequestStatus::Rejected->value)
            ->assertJsonPath('data.review_comment', 'Documents légaux incomplets — RC manquant.');

        $fresh = $request->fresh();
        $this->assertSame(AgencyUpgradeRequestStatus::Rejected, $fresh->status);
        $this->assertSame($reviewer->id, (int) $fresh->reviewed_by);

        Notification::assertSentTo($submitter, AgencyUpgradeRejectedNotification::class);
    }

    public function test_super_admin_reject_without_comment_returns_422(): void
    {
        Notification::fake();
        $this->asSuperAdmin();
        $request = $this->pendingRequest();

        $this->postJson("/api/admin/agency-upgrade-requests/{$request->id}/reject", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['comment']);

        $this->assertSame(AgencyUpgradeRequestStatus::Pending, $request->fresh()->status);
        Notification::assertNothingSent();
    }

    public function test_super_admin_reject_with_too_short_comment_returns_422(): void
    {
        Notification::fake();
        $this->asSuperAdmin();
        $request = $this->pendingRequest();

        $this->postJson("/api/admin/agency-upgrade-requests/{$request->id}/reject", [
            'comment' => 'no',
        ])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['comment']);
    }

    public function test_approving_already_approved_request_returns_422(): void
    {
        Event::fake([AgencyUpgradeApproved::class]);
        Notification::fake();

        $this->asSuperAdmin();
        $agency = Agency::factory()->create(['kind' => AgencyKind::Individual]);
        $request = AgencyUpgradeRequest::factory()->approved()->create([
            'agency_id' => $agency->id,
        ]);

        $this->postJson("/api/admin/agency-upgrade-requests/{$request->id}/approve", [])
            ->assertStatus(422);

        Event::assertNotDispatched(AgencyUpgradeApproved::class);
        Notification::assertNothingSent();
    }

    public function test_rejecting_already_rejected_request_returns_422(): void
    {
        Notification::fake();

        $this->asSuperAdmin();
        $agency = Agency::factory()->create(['kind' => AgencyKind::Individual]);
        $request = AgencyUpgradeRequest::factory()->rejected()->create([
            'agency_id' => $agency->id,
        ]);

        $this->postJson("/api/admin/agency-upgrade-requests/{$request->id}/reject", [
            'comment' => 'Trying again — should still 422.',
        ])->assertStatus(422);

        Notification::assertNothingSent();
    }

    public function test_pending_count_endpoint_returns_correct_total(): void
    {
        $this->asSuperAdmin();

        $this->pendingRequest();
        $this->pendingRequest();
        $agency = Agency::factory()->create(['kind' => AgencyKind::Individual]);
        AgencyUpgradeRequest::factory()->approved()->create(['agency_id' => $agency->id]);

        $this->getJson('/api/admin/agency-upgrade-requests/pending-count')
            ->assertStatus(200)
            ->assertJson(['count' => 2]);
    }

    public function test_activity_log_entries_are_recorded_for_decisions(): void
    {
        Notification::fake();
        Event::fake([AgencyUpgradeApproved::class]);

        $this->asSuperAdmin();
        $approved = $this->pendingRequest();
        $rejected = $this->pendingRequest();

        $this->postJson("/api/admin/agency-upgrade-requests/{$approved->id}/approve", [])
            ->assertStatus(200);
        $this->postJson("/api/admin/agency-upgrade-requests/{$rejected->id}/reject", [
            'comment' => 'Motif clair et explicite.',
        ])->assertStatus(200);

        $this->assertNotNull(
            Activity::query()->where('event', 'agency_upgrade_approved')->first(),
            'agency_upgrade_approved activity should be logged',
        );
        $this->assertNotNull(
            Activity::query()->where('event', 'agency_upgrade_rejected')->first(),
            'agency_upgrade_rejected activity should be logged',
        );
    }

    /**
     * TCK-991 (P49.05) — une agence suspendue entre la demande et la revue ne passe pas en
     * `standard` : 422, la demande reste `pending`. Une agence `inactive` reste approuvable
     * (ADR-0048 : la mise en conformité, que le passage peut servir).
     */
    public function test_approving_a_request_of_a_suspended_agency_returns_422_and_stays_pending(): void
    {
        Event::fake([AgencyUpgradeApproved::class]);
        Notification::fake();

        $this->asSuperAdmin();
        $agency = Agency::factory()->create(['kind' => AgencyKind::Individual, 'status' => AgencyStatus::Suspended]);
        $request = $this->pendingRequest($agency);

        $this->postJson("/api/admin/agency-upgrade-requests/{$request->id}/approve", [])
            ->assertStatus(422)
            ->assertJsonPath('code', 'agency.suspended');

        $this->assertSame(AgencyUpgradeRequestStatus::Pending, $request->fresh()->status);
        $this->assertSame(AgencyKind::Individual, $agency->fresh()->kind);
        Event::assertNotDispatched(AgencyUpgradeApproved::class);
        Notification::assertNothingSent();
    }

    public function test_approving_a_request_of_an_inactive_agency_still_flips_it(): void
    {
        Event::fake([AgencyUpgradeApproved::class]);
        Notification::fake();

        $this->asSuperAdmin();
        $agency = Agency::factory()->create(['kind' => AgencyKind::Individual, 'status' => AgencyStatus::Inactive]);
        $request = $this->pendingRequest($agency);

        $this->postJson("/api/admin/agency-upgrade-requests/{$request->id}/approve", [])->assertOk();

        $this->assertSame(AgencyUpgradeRequestStatus::Approved, $request->fresh()->status);
        $this->assertSame(AgencyKind::Standard, $agency->fresh()->kind);
    }

    /**
     * TCK-1003 (P49.02) — la demande ne porte pas les pièces du dossier KYC (`rccm`, `ninea`,
     * `director_id`) : un dossier vérifié est exigé avant l'approbation, sans quoi la bascule
     * gèlerait les reversements de la plateforme (`platform_payout.agency_unverified`).
     */
    public function test_approving_a_request_without_a_verified_kyc_dossier_returns_422_and_stays_pending(): void
    {
        Event::fake([AgencyUpgradeApproved::class]);
        Notification::fake();
        $this->asSuperAdmin();

        $sansDossier = $this->pendingRequest(kycVerified: false);
        $agency = Agency::factory()->create(['kind' => AgencyKind::Individual]);
        KycDossier::query()->create([
            'subject_type' => Agency::class, 'subject_id' => $agency->id,
            'status' => KycDossierStatus::Submitted, 'metadata' => [],
        ]);
        $dossierSoumis = $this->pendingRequest($agency, kycVerified: false);

        foreach ([$sansDossier, $dossierSoumis] as $request) {
            $this->postJson("/api/admin/agency-upgrade-requests/{$request->id}/approve", [])
                ->assertStatus(422)
                ->assertJsonPath('code', 'agency_upgrade.kyc_not_verified');

            $this->assertSame(AgencyUpgradeRequestStatus::Pending, $request->fresh()->status);
            $this->assertSame(AgencyKind::Individual, $request->agency->fresh()->kind);
        }

        Event::assertNotDispatched(AgencyUpgradeApproved::class);
        Notification::assertNothingSent();
    }

    /** TCK-1003 — la revue le dit avant le geste : le détail porte l'état du dossier KYC. */
    public function test_request_detail_exposes_the_agency_kyc_status(): void
    {
        $this->asSuperAdmin();
        $verified = $this->pendingRequest();
        $missing = $this->pendingRequest(kycVerified: false);

        $this->getJson("/api/admin/agency-upgrade-requests/{$verified->id}")
            ->assertOk()
            ->assertJsonPath('data.agency.kyc_status', 'verified');
        $this->getJson("/api/admin/agency-upgrade-requests/{$missing->id}")
            ->assertOk()
            ->assertJsonPath('data.agency.kyc_status', null);
    }

    /**
     * TCK-3086 — la file mène au dossier KYC soumis et le date ; la demande dit qui a vérifié le KYC, et quand. Lus sur
     * le dossier déjà chargé ; sans dossier, `null`.
     */
    public function test_la_file_et_la_demande_disent_le_dossier_kyc(): void
    {
        $this->asSuperAdmin();
        $cheikh = User::factory()->create(['first_name' => 'Cheikh', 'last_name' => 'Ba']);
        $verifiee = $this->pendingRequest();
        KycDossier::query()->where('subject_id', $verifiee->agency_id)->update([
            'reviewed_by' => $cheikh->id, 'reviewed_at' => '2026-11-21 10:00:00', 'submitted_at' => '2026-11-20 09:00:00',
        ]);
        $sansDossier = $this->pendingRequest(kycVerified: false);
        $dossier = KycDossier::query()->where('subject_id', $verifiee->agency_id)->firstOrFail();

        $lignes = collect($this->getJson('/api/admin/agency-upgrade-requests')->assertOk()->json('data'))->keyBy('id');
        $this->assertSame($dossier->id, $lignes[$verifiee->id]['kyc_dossier_id']);
        $this->assertSame('2026-11-20T09:00:00+00:00', $lignes[$verifiee->id]['kyc_submitted_at']);
        $this->assertNull($lignes[$sansDossier->id]['kyc_dossier_id']);
        $this->assertNull($lignes[$sansDossier->id]['kyc_submitted_at']);

        $this->getJson("/api/admin/agency-upgrade-requests/{$verifiee->id}")->assertOk()
            ->assertJsonPath('data.agency.kyc_reviewed_at', '2026-11-21T10:00:00+00:00')
            ->assertJsonPath('data.agency.kyc_reviewer_name', 'Cheikh Ba');
        $this->getJson("/api/admin/agency-upgrade-requests/{$sansDossier->id}")->assertOk()
            ->assertJsonPath('data.agency.kyc_reviewed_at', null)
            ->assertJsonPath('data.agency.kyc_reviewer_name', null);
    }

    /**
     * TCK-1003 (P49.02) — de bout en bout : sans KYC, la demande est refusée et l'agence, restée
     * `individual`, garde ses reversements approuvables ; avec un dossier vérifié par le parcours
     * réel, la bascule passe et le reversement de la plateforme s'approuve encore.
     */
    public function test_end_to_end_upgrade_then_platform_payout_approval(): void
    {
        Notification::fake();
        $this->asSuperAdmin();
        $agency = Agency::factory()->individual()->create(['is_verified' => false, 'verified_at' => null]);
        $payout = PlatformPayout::factory()->create(['agency_id' => $agency->id]);
        $request = $this->pendingRequest($agency, kycVerified: false);

        $this->postJson("/api/admin/agency-upgrade-requests/{$request->id}/approve", [])
            ->assertStatus(422)
            ->assertJsonPath('code', 'agency_upgrade.kyc_not_verified');
        $this->assertSame(AgencyKind::Individual, $agency->fresh()->kind);

        // Le dossier KYC suit son parcours : trois pièces, soumission, vérification.
        $kyc = app(KycWorkflowService::class);
        $reviewer = $this->asSuperAdmin();
        $dossier = $kyc->dossierForAgency($agency);
        foreach (KycWorkflowService::AGENCY_REQUIRED_DOCUMENTS as $type) {
            $kyc->upload($dossier, UploadedFile::fake()->create("{$type}.pdf", 10, 'application/pdf'), $type, $type === 'director_id' ? now()->addYear()->toDateString() : null);
        }
        $kyc->submit($dossier->fresh(), $reviewer);
        $kyc->verify($dossier->fresh(), $reviewer);

        $this->postJson("/api/admin/agency-upgrade-requests/{$request->id}/approve", [])->assertOk();
        $fresh = $agency->fresh();
        $this->assertSame(AgencyKind::Standard, $fresh->kind);
        $this->assertTrue($fresh->is_verified);

        $this->asSuperAdmin();
        $this->postJson("/api/admin/payouts/{$payout->id}/approve")
            ->assertOk()
            ->assertJsonPath('data.status', 'approved');
    }
}
