<?php

namespace Tests\Feature\ServiceProvider;

use App\Exceptions\ApiError;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\ServiceProviderProfileStatus;
use App\Models\Invitation;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Property;
use App\Models\User;
use App\Services\Invitation\InvitationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Support\MaintenanceActors;
use Tests\TestCase;

/**
 * TCK-592 — AC7 (B17) et les endpoints de fin / pause / reprise d'une collaboration.
 *
 * Aucun endpoint ne mettait fin à une collaboration, et la contrainte d'unicité ignorait
 * `deleted_at` : une ligne supprimée en douceur interdisait toute ré-invitation du même couple
 * (23505).
 */
class ServiceProviderCollaborationLifecycleTest extends TestCase
{
    use MaintenanceActors, RefreshDatabase;

    public function test_end_then_resume_keeps_a_single_live_row(): void
    {
        [$agency, $admin] = $this->agencyWithAdmin();
        $provider = $this->providerFor($agency);
        $sp = $provider->serviceProviderProfile;

        Sanctum::actingAs($admin);
        $url = "/api/agencies/{$agency->id}/service-providers/{$sp->id}/collaboration";

        $this->patchJson($url, ['status' => 'ended'])->assertOk()->assertJsonPath('data.status', 'ended');
        $this->patchJson($url, ['status' => 'active'])->assertOk()->assertJsonPath('data.status', 'active')
            ->assertJsonPath('data.ended_at', null);

        $rows = ServiceProviderAgencyCollaboration::query()
            ->where('service_provider_profile_id', $sp->id)->where('agency_id', $agency->id)->get();
        $this->assertCount(1, $rows);
        $this->assertSame(CollaborationStatus::Active, $rows->sole()->status);
    }

    /** Une ligne supprimée en douceur ne bloque plus une création du même couple. */
    public function test_soft_deleted_row_does_not_block_a_new_one(): void
    {
        $agency = Agency::factory()->create();
        $sp = $this->providerFor($agency)->serviceProviderProfile;

        ServiceProviderAgencyCollaboration::query()->where('service_provider_profile_id', $sp->id)->sole()->delete();

        $fresh = ServiceProviderAgencyCollaboration::query()->create([
            'service_provider_profile_id' => $sp->id,
            'agency_id' => $agency->id,
            'status' => CollaborationStatus::Active->value,
            'started_at' => now()->toDateString(),
        ]);

        $this->assertNotNull($fresh->id);
        $this->assertSame(2, ServiceProviderAgencyCollaboration::withTrashed()->where('service_provider_profile_id', $sp->id)->count());
    }

    public function test_agency_pause_is_recorded_and_closes_access(): void
    {
        [$agency, $admin] = $this->agencyWithAdmin();
        ['mr' => $mr, 'provider' => $provider] = $this->scenarioIn($agency, MaintenanceStatus::InProgress);

        Sanctum::actingAs($admin);
        $this->patchJson("/api/agencies/{$agency->id}/service-providers/{$provider->serviceProviderProfile->id}/collaboration", ['status' => 'paused'])
            ->assertOk()
            ->assertJsonPath('data.status', 'paused')
            ->assertJsonPath('data.paused_by', $admin->id);

        Sanctum::actingAs($provider);
        $this->getJson("/api/maintenance-requests/{$mr->id}")->assertForbidden();
    }

    public function test_provider_ends_own_collaboration_and_keeps_completed_work(): void
    {
        $agency = Agency::factory()->create();
        ['mr' => $running, 'provider' => $provider, 'property' => $property] = $this->scenarioIn($agency, MaintenanceStatus::InProgress);
        $done = MaintenanceRequest::factory()->create([
            'property_id' => $property->id,
            'assigned_to' => $provider->id,
            'status' => MaintenanceStatus::Completed,
        ]);
        $collaboration = $provider->serviceProviderProfile->agencyCollaborations()->sole();

        Sanctum::actingAs($provider);
        $this->patchJson("/api/me/service-provider/collaborations/{$collaboration->id}", ['status' => 'ended'])->assertOk();

        $this->assertNull($running->refresh()->assigned_to);
        $this->assertSame(MaintenanceStatus::Open, $running->status);
        $this->assertSame($provider->id, $done->refresh()->assigned_to);
        $this->assertSame(MaintenanceStatus::Completed, $done->status);
    }

    /** TCK-4048 (P354.08) — l'intervention rendue n'est plus commencée : le démarrage du suivant pose SA date. */
    public function test_le_demarrage_du_partant_ne_reste_pas_au_suivant(): void
    {
        [$agency, $admin] = $this->agencyWithAdmin();
        ['mr' => $mr, 'provider' => $partant] = $this->scenarioIn($agency, MaintenanceStatus::InProgress);
        $mr->forceFill(['started_at' => now()->subDays(8)])->save();
        $this->freezeSecond();

        Sanctum::actingAs($admin);
        $this->patchJson("/api/agencies/{$agency->id}/service-providers/{$partant->serviceProviderProfile->id}/collaboration", ['status' => 'ended'])->assertOk();
        $this->assertSame(MaintenanceStatus::Open, $mr->refresh()->status);
        $this->assertNull($mr->started_at);

        $suivant = $this->providerFor($agency);
        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $suivant->id])->assertOk();
        Sanctum::actingAs($suivant);
        $this->putJson("/api/maintenance-requests/{$mr->id}/status", ['status' => 'in_progress'])->assertOk();
        $this->assertEquals(now(), $mr->refresh()->started_at);
    }

    /** TCK-4052 (P354.07) — avant la pause : les passages à venir du prestataire dans CETTE agence, et eux seuls. */
    public function test_les_passages_a_venir_se_lisent_avant_la_pause(): void
    {
        [$agency, $admin] = $this->agencyWithAdmin();
        ['mr' => $second, 'provider' => $provider, 'property' => $property] = $this->scenarioIn($agency, MaintenanceStatus::InProgress);
        $second->forceFill(['scheduled_at' => now()->addDays(3)])->save();
        $passage = fn (array $champs) => MaintenanceRequest::factory()->create([
            'property_id' => $property->id, 'assigned_to' => $provider->id, 'status' => MaintenanceStatus::Assigned, 'scheduled_at' => now()->addDay(), ...$champs,
        ]);
        $premier = $passage([]);
        $passage(['scheduled_at' => now()->subHour()]);
        $passage(['scheduled_at' => null]);
        $passage(['status' => MaintenanceStatus::Completed]);
        $passage(['status' => MaintenanceStatus::Cancelled]);
        $passage(['assigned_to' => $this->providerFor($agency)->id]);
        $ailleurs = Agency::factory()->create();
        $passage(['property_id' => Property::factory()->create(['agency_id' => $ailleurs->id])->id]);

        $url = "/api/agencies/{$agency->id}/service-providers/{$provider->serviceProviderProfile->id}/upcoming-visits";
        Sanctum::actingAs($admin);
        $this->getJson($url)->assertOk()->assertExactJson([
            'data' => array_map(fn (MaintenanceRequest $mr): array => [
                'id' => $mr->id, 'title' => $mr->title, 'scheduled_at' => $mr->refresh()->scheduled_at->utc()->format(DATE_ATOM), 'property_title' => $property->title,
            ], [$premier, $second]),
            'meta' => ['total' => 2],
        ]);
        $this->assertSame($provider->id, $premier->refresh()->assigned_to);

        // Un prestataire sans collaboration avec l'agence n'y existe pas ; ni lui ni une autre agence ne lisent cette liste.
        $this->getJson("/api/agencies/{$agency->id}/service-providers/{$this->providerFor($ailleurs)->serviceProviderProfile->id}/upcoming-visits")->assertNotFound();
        Sanctum::actingAs($provider);
        $this->getJson($url)->assertForbidden();
        Sanctum::actingAs($this->agencyWithAdmin()[1]);
        $this->getJson($url)->assertForbidden();
    }

    /** TCK-4052 — en pause, il quitte le carnet par défaut, qui dit combien le sont ; le filtre le rend, sans les invitations. */
    public function test_le_carnet_compte_les_prestataires_en_pause(): void
    {
        [$agency, $admin] = $this->agencyWithAdmin();
        $sp = $this->providerFor($agency)->serviceProviderProfile;
        $this->providerFor($agency, CollaborationStatus::Paused, ServiceProviderProfileStatus::Draft);
        $this->providerFor(Agency::factory()->create(), CollaborationStatus::Paused);
        Sanctum::actingAs($admin);
        $url = "/api/agencies/{$agency->id}/service-providers";
        $this->getJson($url)->assertOk()->assertJsonPath('meta.paused_count', 0);

        $this->patchJson("{$url}/{$sp->id}/collaboration", ['status' => 'paused'])->assertOk();

        $this->assertNotContains($sp->id, $this->getJson($url)->assertOk()->assertJsonPath('meta.paused_count', 1)->json('data.*.id'));
        $this->assertSame([$sp->id], $this->getJson("{$url}?filter[collaboration_status]=paused&filter[status]=active")->assertOk()->json('data.*.id'));
    }

    /** La pause et la reprise sont des gestes de l'agence, pas du prestataire. */
    public function test_provider_cannot_pause_or_resume(): void
    {
        $agency = Agency::factory()->create();
        $provider = $this->providerFor($agency);
        $collaboration = $provider->serviceProviderProfile->agencyCollaborations()->sole();

        Sanctum::actingAs($provider);
        $this->patchJson("/api/me/service-provider/collaborations/{$collaboration->id}", ['status' => 'paused'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('status');
        $this->patchJson("/api/agencies/{$agency->id}/service-providers/{$provider->serviceProviderProfile->id}/collaboration", ['status' => 'paused'])
            ->assertForbidden();

        $this->assertSame(CollaborationStatus::Active, $collaboration->refresh()->status);
    }

    public function test_another_user_cannot_end_someone_elses_collaboration(): void
    {
        $agency = Agency::factory()->create();
        $collaboration = $this->providerFor($agency)->serviceProviderProfile->agencyCollaborations()->sole();

        Sanctum::actingAs($this->providerFor($agency));
        $this->patchJson("/api/me/service-provider/collaborations/{$collaboration->id}", ['status' => 'ended'])->assertForbidden();

        $this->assertSame(CollaborationStatus::Active, $collaboration->refresh()->status);
    }

    public function test_agent_without_invite_right_cannot_change_a_collaboration(): void
    {
        $agency = Agency::factory()->create(['kind' => AgencyKind::Standard]);
        $provider = $this->providerFor($agency);

        Sanctum::actingAs($this->agentOf($agency));
        $this->patchJson("/api/agencies/{$agency->id}/service-providers/{$provider->serviceProviderProfile->id}/collaboration", ['status' => 'ended'])
            ->assertForbidden();
    }

    /**
     * TCK-3904 (P334.02) — une pause ne se lève que par celui qui l'a posée (TCK-592) : l'invitation que l'agence avait
     * envoyée AVANT de mettre en pause ne rouvre pas la collaboration. Celle d'une autre agence ne change pas.
     */
    public function test_a_pause_revokes_the_invitations_this_agency_sent_before_it(): void
    {
        [$agency, $admin] = $this->agencyWithAdmin();
        [$other, $otherAdmin] = $this->agencyWithAdmin();
        $provider = $this->providerFor($agency);
        $url = "/api/agencies/{$agency->id}/service-providers/{$provider->serviceProviderProfile->id}/collaboration";

        Sanctum::actingAs($admin);
        $this->patchJson($url, ['status' => 'ended'])->assertOk();
        $before = $this->invite($agency, $admin, $provider);
        $elsewhere = $this->invite($other, $otherAdmin, $provider);
        Sanctum::actingAs($admin);
        $this->patchJson($url, ['status' => 'active'])->assertOk();
        $this->patchJson($url, ['status' => 'paused'])->assertOk();

        $this->assertSame(InvitationStatus::Revoked, $before->refresh()->status);
        $this->assertSame(InvitationStatus::Sent, $elsewhere->refresh()->status);

        Sanctum::actingAs($provider);
        $this->postJson("/api/invitations/{$before->token}/accept")->assertStatus(410)
            ->assertJsonPath('code', 'invitation.token_revoked');
        $collaboration = $this->collaborationOf($provider, $agency);
        $this->assertSame(CollaborationStatus::Paused, $collaboration->status);
        $this->assertSame($admin->id, $collaboration->metadata['paused_by']);

        $this->postJson("/api/invitations/{$elsewhere->token}/accept")->assertOk();
        $this->assertSame(CollaborationStatus::Active, $this->collaborationOf($provider, $other)->status);
    }

    /** TCK-3904 — l'invitation envoyée après la pause est le rappel de l'agence : elle rouvre, et la ligne ne dit plus la pause. */
    public function test_an_invitation_sent_after_the_pause_reopens_the_collaboration(): void
    {
        [$agency, $admin] = $this->agencyWithAdmin();
        $provider = $this->providerFor($agency);

        Sanctum::actingAs($admin);
        $this->patchJson("/api/agencies/{$agency->id}/service-providers/{$provider->serviceProviderProfile->id}/collaboration", ['status' => 'paused'])->assertOk();
        $invitation = $this->invite($agency, $admin, $provider);
        Sanctum::actingAs($provider);
        $this->postJson("/api/invitations/{$invitation->token}/accept")->assertOk();

        $collaboration = $this->collaborationOf($provider, $agency);
        $this->assertSame(CollaborationStatus::Active, $collaboration->status);
        $this->assertArrayNotHasKey('paused_by', $collaboration->metadata ?? []);
        $this->assertArrayNotHasKey('paused_at', $collaboration->metadata ?? []);
    }

    /** TCK-3904 — l'acceptation partie avant la pause, et qui a attendu le verrou du profil, relit l'invitation. */
    public function test_an_acceptance_that_waited_for_the_pause_is_refused(): void
    {
        [$agency, $admin] = $this->agencyWithAdmin();
        $provider = $this->providerFor($agency);
        $url = "/api/agencies/{$agency->id}/service-providers/{$provider->serviceProviderProfile->id}/collaboration";
        Sanctum::actingAs($admin);
        $this->patchJson($url, ['status' => 'ended'])->assertOk();
        $loadedBeforeThePause = $this->invite($agency, $admin, $provider);
        Sanctum::actingAs($admin);
        $this->patchJson($url, ['status' => 'active'])->assertOk();
        $this->patchJson($url, ['status' => 'paused'])->assertOk();

        $this->assertThrows(
            fn () => app(InvitationService::class)->acceptByVerifiedPhone($loadedBeforeThePause, $provider),
            fn (ApiError $e): bool => $e->getStatusCode() === 410,
        );
        $this->assertSame(CollaborationStatus::Paused, $this->collaborationOf($provider, $agency)->status);
    }

    /**
     * TCK-3906 (P334.03) — le prestataire qui a quitté l'agence ne revient qu'en acceptant une invitation : la même ligne
     * reprend, une seule ligne vivante par couple (TCK-592, AC7).
     */
    public function test_a_collaboration_the_provider_left_reopens_by_an_accepted_invitation_only(): void
    {
        [$agency, $admin] = $this->agencyWithAdmin();
        $provider = $this->providerFor($agency);
        $row = $this->collaborationOf($provider, $agency);
        $url = "/api/agencies/{$agency->id}/service-providers/{$provider->serviceProviderProfile->id}/collaboration";

        Sanctum::actingAs($provider);
        $this->patchJson("/api/me/service-provider/collaborations/{$row->id}", ['status' => 'ended'])->assertOk();
        $this->assertSame($provider->id, $row->refresh()->metadata['ended_by']);
        $this->assertNotEmpty($row->metadata['ended_at']);
        $this->assertSame([$admin->id], $this->toldOf('provider_collaboration.ended_by_provider'));

        Sanctum::actingAs($admin);
        $this->patchJson($url, ['status' => 'active'])->assertStatus(422)
            ->assertJsonPath('code', 'maintenance.collaboration_ended_by_provider');
        $this->assertSame(CollaborationStatus::Ended, $row->refresh()->status);

        $invitation = $this->invite($agency, $admin, $provider);
        Sanctum::actingAs($provider);
        $this->postJson("/api/invitations/{$invitation->token}/accept")->assertOk();
        $reopened = $this->collaborationOf($provider, $agency);
        $this->assertSame($row->id, $reopened->id);
        $this->assertSame(CollaborationStatus::Active, $reopened->status);
        $this->assertNull($reopened->ended_at);
        $this->assertArrayNotHasKey('ended_by', $reopened->metadata ?? []);
        $this->assertSame([], $this->toldOf('provider_collaboration.resumed'));
    }

    /** TCK-3906 — l'agence reprend ce qu'elle a arrêté elle-même, et une fin d'avant, sans auteur ; le prestataire est prévenu. */
    public function test_the_agency_resumes_its_own_end_and_the_provider_is_told(): void
    {
        [$agency, $admin] = $this->agencyWithAdmin();
        $provider = $this->providerFor($agency);
        $url = "/api/agencies/{$agency->id}/service-providers/{$provider->serviceProviderProfile->id}/collaboration";

        Sanctum::actingAs($admin);
        $this->patchJson($url, ['status' => 'ended'])->assertOk();
        $this->assertSame([$provider->id], $this->toldOf('provider_collaboration.ended_by_agency'));
        $this->assertSame([], $this->toldOf('provider_collaboration.ended_by_provider'));
        $this->patchJson($url, ['status' => 'active'])->assertOk();
        $this->assertSame([$provider->id], $this->toldOf('provider_collaboration.resumed'));

        $this->collaborationOf($provider, $agency)->forceFill(['status' => CollaborationStatus::Ended, 'metadata' => null])->save();
        $this->patchJson($url, ['status' => 'active'])->assertOk();
    }

    /** @return list<int> les destinataires du code, dans la cloche */
    private function toldOf(string $code): array
    {
        return AppNotification::query()->where('code', $code)->orderBy('user_id')->pluck('user_id')->map(fn ($id): int => (int) $id)->all();
    }

    private function invite(Agency $agency, User $admin, User $provider): Invitation
    {
        Sanctum::actingAs($admin);

        return Invitation::query()->findOrFail($this->postJson("/api/agencies/{$agency->id}/service-providers/invite", [
            'email' => $provider->email, 'first_name' => 'Prestataire', 'last_name' => 'Rappelé',
        ])->assertCreated()->json('data.id'));
    }

    private function collaborationOf(User $provider, Agency $agency): ServiceProviderAgencyCollaboration
    {
        return ServiceProviderAgencyCollaboration::query()
            ->where('service_provider_profile_id', $provider->serviceProviderProfile->id)->where('agency_id', $agency->id)->sole();
    }

    /** @return array{Agency, User} */
    private function agencyWithAdmin(): array
    {
        $agency = Agency::factory()->create(['kind' => AgencyKind::Standard]);
        // Le second facteur : inviter un membre du carnet l'exige d'un administrateur.
        $admin = User::factory()->create(['two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET]);
        AgencyAdminProfile::query()->create(['user_id' => $admin->id, 'agency_id' => $agency->id]);

        return [$agency, $admin];
    }

    /** @return array{mr: MaintenanceRequest, provider: User, property: Property} */
    private function scenarioIn(Agency $agency, MaintenanceStatus $status): array
    {
        $landlord = $this->landlordOf($agency);
        $property = Property::factory()->create(['user_id' => $landlord->id, 'agency_id' => $agency->id]);
        $provider = $this->providerFor($agency);
        $mr = MaintenanceRequest::factory()->create([
            'property_id' => $property->id,
            'assigned_to' => $provider->id,
            'status' => $status,
        ]);

        return compact('mr', 'provider', 'property');
    }
}
