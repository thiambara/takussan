<?php

namespace Tests\Feature\ServiceProvider;

use App\Models\Agency;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\ServiceProviderProfileStatus;
use App\Models\Invitation;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * TCK-592 — AC18 (P18) : le lien profond d'une invitation mène à une demande que le nouveau
 * prestataire peut ouvrir.
 *
 * `metadata.from_maintenance_request_id` n'était validé que comme un entier : une invitation pouvait
 * porter la demande d'une autre agence. Et la fin d'onboarding renvoyait vers une demande qui ne lui
 * était pas assignée — un 403 au bout du parcours.
 */
class ServiceProviderInvitationDeepLinkTest extends TestCase
{
    use RefreshDatabase;

    public function test_request_of_another_agency_is_refused(): void
    {
        Mail::fake();
        [$agency, $admin] = $this->agencyWithAdmin();
        $foreign = $this->requestIn(Agency::factory()->create());

        Sanctum::actingAs($admin);

        $this->invite($agency, $foreign->id)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('metadata.from_maintenance_request_id');
    }

    public function test_terminal_request_is_refused(): void
    {
        Mail::fake();
        [$agency, $admin] = $this->agencyWithAdmin();
        $closed = $this->requestIn($agency, MaintenanceStatus::Closed);

        Sanctum::actingAs($admin);

        $this->invite($agency, $closed->id)
            ->assertUnprocessable()
            ->assertJsonValidationErrors('metadata.from_maintenance_request_id');
    }

    public function test_onboarding_assigns_the_deep_linked_request(): void
    {
        Mail::fake();
        [$agency, $admin] = $this->agencyWithAdmin();
        $mr = $this->requestIn($agency);

        Sanctum::actingAs($admin);
        $this->invite($agency, $mr->id)->assertCreated();

        $invitation = Invitation::query()->where('email', 'plombier@example.com')->firstOrFail();
        // TCK-2610 (ADR-0094 § 7) — l'invité ouvre le lien hors de la session de l'invitant : connecté, il accepterait pour ce compte.
        $this->app['auth']->forgetGuards();
        $this->postJson("/api/invitations/{$invitation->token}/accept", [
            'first_name' => 'Demba',
            'last_name' => 'Sow',
            'password' => 'Secret123!',
        ])->assertOk();

        $sp = ServiceProviderProfile::query()->findOrFail($invitation->invitable_id);
        $provider = User::query()->findOrFail($sp->user_id);
        $provider->forceFill(['phone_verified_at' => now()])->save();

        Sanctum::actingAs($provider);
        $this->postJson('/api/service-provider/onboard/complete', ['sp_profile_id' => $sp->id, 'maintenance_request_id' => $mr->id])
            ->assertOk()
            ->assertJsonPath('data.redirect_to_maintenance_request_id', $mr->id);

        $this->assertSame($provider->id, $mr->refresh()->assigned_to);
        $this->assertNull($mr->accepted_at);
        $this->getJson("/api/maintenance-requests/{$mr->id}")->assertOk();
    }

    /**
     * verif-592, B1 (sonde v07) — la fin d'onboarding REJOUÉE ne reprend pas une intervention
     * réassignée entre-temps, acceptée et démarrée par un autre prestataire.
     */
    public function test_replay_does_not_take_back_a_reassigned_request(): void
    {
        Mail::fake();
        [$agency, $admin] = $this->agencyWithAdmin();
        $mr = $this->requestIn($agency);
        [$sp, $invited] = $this->onboardedThrough($agency, $admin, $mr);
        $this->assertSame($invited->id, $mr->refresh()->assigned_to);

        $other = $this->providerOf($agency);
        Sanctum::actingAs($admin);
        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $other->id])->assertOk();
        Sanctum::actingAs($other);
        $this->postJson("/api/maintenance-requests/{$mr->id}/accept")->assertOk();
        $this->putJson("/api/maintenance-requests/{$mr->id}/status", ['status' => 'in_progress'])->assertOk();

        Sanctum::actingAs($invited);
        $this->postJson('/api/service-provider/onboard/complete', ['sp_profile_id' => $sp->id, 'maintenance_request_id' => $mr->id])->assertOk();

        $mr->refresh();
        $this->assertSame($other->id, $mr->assigned_to);
        $this->assertNotNull($mr->accepted_at);
        $this->assertSame(MaintenanceStatus::InProgress, $mr->status);
    }

    /** Une fois par invitation : désassigné puis rejoué, le prestataire ne se la reprend pas. */
    public function test_replay_does_not_take_back_a_request_freed_since(): void
    {
        Mail::fake();
        [$agency, $admin] = $this->agencyWithAdmin();
        $mr = $this->requestIn($agency);
        [$sp, $invited] = $this->onboardedThrough($agency, $admin, $mr);

        Sanctum::actingAs($admin);
        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => null])->assertOk();
        $this->assertNull($mr->refresh()->assigned_to);

        Sanctum::actingAs($invited);
        $this->postJson('/api/service-provider/onboard/complete', ['sp_profile_id' => $sp->id, 'maintenance_request_id' => $mr->id])->assertOk();

        $this->assertNull($mr->refresh()->assigned_to);
    }

    /** Une demande déjà tenue par un autre n'est pas prise, même à la première fin d'onboarding. */
    public function test_a_request_assigned_meanwhile_is_not_taken(): void
    {
        Mail::fake();
        [$agency, $admin] = $this->agencyWithAdmin();
        $mr = $this->requestIn($agency);
        $other = $this->providerOf($agency);

        [$sp, $invited] = $this->onboardedThrough($agency, $admin, $mr, function () use ($mr, $other): void {
            $mr->forceFill(['assigned_to' => $other->id])->save();
        });

        $this->assertSame($other->id, $mr->refresh()->assigned_to);
    }

    /**
     * verif-592 passe 2 (N2, sonde p01) — le lien se consomme à la PREMIÈRE fin d'onboarding, même
     * sans assignation : la demande prise par un autre, puis rendue par son refus, ne revient pas
     * au prestataire invité qui rejoue la fin d'onboarding.
     */
    public function test_the_link_is_consumed_even_when_the_first_completion_assigns_nothing(): void
    {
        Mail::fake();
        [$agency, $admin] = $this->agencyWithAdmin();
        $mr = $this->requestIn($agency);
        $other = $this->providerOf($agency);

        [$sp, $invited] = $this->onboardedThrough($agency, $admin, $mr, function () use ($mr, $other): void {
            $mr->forceFill(['assigned_to' => $other->id])->save();
        });
        $this->assertSame($other->id, $mr->refresh()->assigned_to);
        $this->assertNotNull(data_get($sp->invitations()->firstOrFail()->metadata, 'deep_link_consumed_at'));

        Sanctum::actingAs($other);
        $this->postJson("/api/maintenance-requests/{$mr->id}/decline", ['reason' => 'Pas disponible'])->assertOk();
        $this->assertNull($mr->refresh()->assigned_to);

        Sanctum::actingAs($invited);
        $this->postJson('/api/service-provider/onboard/complete', ['sp_profile_id' => $sp->id, 'maintenance_request_id' => $mr->id])->assertOk();

        $this->assertNull($mr->refresh()->assigned_to);
    }

    /** `completed` n'est pas terminal, mais les travaux sont faits : rien à assigner. */
    public function test_a_completed_request_is_not_assigned(): void
    {
        Mail::fake();
        [$agency, $admin] = $this->agencyWithAdmin();
        $mr = $this->requestIn($agency);

        $this->onboardedThrough($agency, $admin, $mr, function () use ($mr): void {
            $mr->forceFill(['status' => MaintenanceStatus::Completed, 'completed_at' => now()])->save();
        });

        $this->assertNull($mr->refresh()->assigned_to);
    }

    /** verif-592, mineur 7 (X17) — l'éligibilité se rejuge en fin d'onboarding. */
    public function test_a_provider_no_longer_assignable_is_not_assigned(): void
    {
        Mail::fake();
        [$agency, $admin] = $this->agencyWithAdmin();
        $mr = $this->requestIn($agency);

        $this->onboardedThrough($agency, $admin, $mr, function (ServiceProviderProfile $sp) use ($agency): void {
            // Une pause posée par l'agence ne se lève pas à la fin d'onboarding.
            ServiceProviderAgencyCollaboration::query()
                ->where('service_provider_profile_id', $sp->id)
                ->where('agency_id', $agency->id)
                ->update(['status' => CollaborationStatus::Paused->value, 'metadata' => json_encode(['paused_by' => 1])]);
        });

        $this->assertNull($mr->refresh()->assigned_to);
    }

    /** Seule l'invitation ACCEPTÉE porte le lien : une invitation plus récente non acceptée, non. */
    public function test_only_the_accepted_invitation_carries_the_link(): void
    {
        Mail::fake();
        [$agency, $admin] = $this->agencyWithAdmin();
        $mr = $this->requestIn($agency);
        $second = $this->requestIn($agency);

        $this->onboardedThrough($agency, $admin, $mr, function (ServiceProviderProfile $sp) use ($second): void {
            $accepted = $sp->invitations()->firstOrFail();
            $pending = $accepted->replicate();
            $pending->forceFill([
                'token' => str_repeat('b', 64),
                'status' => InvitationStatus::Sent,
                'accepted_at' => null,
                'metadata' => ['from_maintenance_request_id' => $second->id],
            ])->save();
        });

        $this->assertNull($second->refresh()->assigned_to);
        $this->assertNotNull($mr->refresh()->assigned_to);
    }

    /**
     * P305.08 — deux agences ont invité le même prestataire, chacune avec son intervention : l'écran montre celle de la
     * plus récente, la fin d'assistant n'assigne qu'elle, et la suivante reste proposée. Un rejeu ne prend rien de plus.
     */
    public function test_deux_interventions_jointes_s_atteignent_l_une_apres_l_autre(): void
    {
        [$sp, $prestataire, $premiere, $seconde] = $this->inviteParDeuxAgences();
        Sanctum::actingAs($prestataire);

        $this->getJson($this->origine($sp))->assertOk()
            ->assertJsonPath('data.id', $seconde->id)
            ->assertJsonPath('data.agency', ['name' => 'Agence Yoff']);
        $this->finir($sp, $seconde->id)->assertOk()->assertJsonPath('data.redirect_to_maintenance_request_id', $seconde->id);
        $this->assertSame($prestataire->id, $seconde->refresh()->assigned_to);
        $this->assertNull($premiere->refresh()->assigned_to);

        // Rejouée, ou sans identifiant : la suivante, que l'écran n'a pas montrée, ne s'assigne pas.
        $this->finir($sp, $seconde->id)->assertOk();
        $this->finir($sp)->assertOk()->assertJsonPath('data.redirect_to_maintenance_request_id', null);
        $this->assertNull($premiere->refresh()->assigned_to);

        $this->getJson($this->origine($sp))->assertOk()
            ->assertJsonPath('data.id', $premiere->id)
            ->assertJsonPath('data.agency', ['name' => 'Agence Mermoz']);
        $this->finir($sp, $premiere->id)->assertOk();
        $this->assertSame($prestataire->id, $premiere->refresh()->assigned_to);
        $this->getJson($this->origine($sp))->assertOk()->assertExactJson(['data' => null]);
    }

    /** P305.08 — l'invitation la plus récente ne porte pas d'intervention : celle de la première reste montrée, avec SON échéance. */
    public function test_une_invitation_plus_recente_sans_intervention_ne_cache_pas_la_premiere(): void
    {
        $this->travelTo(Carbon::parse('2026-11-12 10:00:00', 'UTC'));
        [$sp, $prestataire, $premiere] = $this->inviteParDeuxAgences(secondeAvecIntervention: false);
        Sanctum::actingAs($prestataire);

        $this->getJson($this->origine($sp))->assertOk()
            ->assertJsonPath('data.id', $premiere->id)
            ->assertJsonPath('data.agency', ['name' => 'Agence Mermoz'])
            // 48 h depuis la PREMIÈRE invitation ; la seconde est partie un jour plus tard.
            ->assertJsonPath('data.respond_by', '2026-11-14T10:00:00+00:00');
        $this->finir($sp, $premiere->id)->assertOk();
        $this->assertSame($prestataire->id, $premiere->refresh()->assigned_to);
    }

    /** P305.08 — sans identifiant, la fin d'assistant n'assigne rien et ne consomme aucun lien. */
    public function test_sans_identifiant_rien_ne_s_assigne_et_le_lien_reste(): void
    {
        [$sp, $prestataire, $premiere, $seconde] = $this->inviteParDeuxAgences();
        Sanctum::actingAs($prestataire);

        $this->finir($sp)->assertOk();

        $this->assertNull($premiere->refresh()->assigned_to);
        $this->assertNull($seconde->refresh()->assigned_to);
        $this->getJson($this->origine($sp))->assertOk()->assertJsonPath('data.id', $seconde->id);
    }

    /** P305.08 — une intervention qu'aucune invitation acceptée de ce profil ne porte : refus, avant toute écriture. */
    public function test_l_identifiant_d_une_intervention_etrangere_est_refuse(): void
    {
        [$sp, $prestataire, $premiere] = $this->inviteParDeuxAgences();
        $etrangere = $this->requestIn(Agency::query()->findOrFail($premiere->property->agency_id));
        $sp->forceFill(['status' => ServiceProviderProfileStatus::Draft->value])->save();
        Sanctum::actingAs($prestataire);

        $this->finir($sp, $etrangere->id)->assertUnprocessable()->assertJsonValidationErrors('maintenance_request_id');

        $this->assertNull($etrangere->refresh()->assigned_to);
        $this->assertSame(ServiceProviderProfileStatus::Draft, $sp->refresh()->status);
    }

    /** P305.08 — la plus récente n'est plus à prendre (tenue par un autre, ou collaboration suspendue) : la suivante se montre. */
    public function test_une_intervention_qui_n_est_plus_assignable_laisse_la_place_a_la_suivante(): void
    {
        [$sp, $prestataire, $premiere, $seconde] = $this->inviteParDeuxAgences();
        Sanctum::actingAs($prestataire);

        $seconde->forceFill(['assigned_to' => User::factory()->create()->id])->save();
        $this->getJson($this->origine($sp))->assertOk()->assertJsonPath('data.id', $premiere->id);

        $seconde->forceFill(['assigned_to' => null])->save();
        ServiceProviderAgencyCollaboration::query()->where('agency_id', $seconde->property->agency_id)
            ->update(['status' => CollaborationStatus::Paused->value, 'metadata' => json_encode(['paused_by' => 1])]);
        $this->getJson($this->origine($sp))->assertOk()->assertJsonPath('data.id', $premiere->id);
    }

    private function origine(ServiceProviderProfile $sp): string
    {
        return "/api/me/profiles/{$sp->id}/intervention-d-origine";
    }

    private function finir(ServiceProviderProfile $sp, ?int $intervention = null)
    {
        return $this->postJson('/api/service-provider/onboard/complete', array_filter([
            'sp_profile_id' => $sp->id,
            'maintenance_request_id' => $intervention,
        ]));
    }

    /**
     * Un prestataire dont deux invitations sont acceptées, la seconde un jour après la première.
     *
     * @return array{ServiceProviderProfile, User, MaintenanceRequest, ?MaintenanceRequest}
     */
    private function inviteParDeuxAgences(bool $secondeAvecIntervention = true): array
    {
        $prestataire = User::factory()->create(['phone_verified_at' => now()]);
        $sp = ServiceProviderProfile::factory()->create([
            'user_id' => $prestataire->id,
            'status' => ServiceProviderProfileStatus::Active->value,
        ]);
        $demandes = [];
        foreach (['Agence Mermoz' => true, 'Agence Yoff' => $secondeAvecIntervention] as $nom => $avecIntervention) {
            $agence = Agency::factory()->create(['name' => $nom]);
            ServiceProviderAgencyCollaboration::query()->create([
                'service_provider_profile_id' => $sp->id,
                'agency_id' => $agence->id,
                'status' => CollaborationStatus::Active->value,
                'started_at' => now()->toDateString(),
            ]);
            $demandes[] = $mr = $avecIntervention ? $this->requestIn($agence) : null;
            Invitation::factory()->accepted()->create([
                'email' => $prestataire->email,
                'invited_user_id' => $prestataire->id,
                'agency_id' => $agence->id,
                'role' => 'service_provider',
                'invitable_type' => $sp->getMorphClass(),
                'invitable_id' => $sp->id,
                'metadata' => $mr === null ? [] : ['from_maintenance_request_id' => $mr->id],
            ]);
            $this->travel(1)->days();
        }

        return [$sp, $prestataire, ...$demandes];
    }

    /** @return array{Agency, User} */
    private function agencyWithAdmin(): array
    {
        $agency = Agency::factory()->create(['kind' => AgencyKind::Standard]);
        // TCK-589 — l'admin d'agence agit sous 2FA (`RequireTwoFactor`), comme `actingAsRole`.
        $admin = User::factory()->create([
            'two_factor_enabled' => true,
            'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET,
        ]);
        AgencyAdminProfile::query()->create(['user_id' => $admin->id, 'agency_id' => $agency->id]);

        return [$agency, $admin];
    }

    private function requestIn(Agency $agency, MaintenanceStatus $status = MaintenanceStatus::Open): MaintenanceRequest
    {
        return MaintenanceRequest::factory()->create([
            'property_id' => Property::factory()->create(['agency_id' => $agency->id])->id,
            'assigned_to' => null,
            'status' => $status,
        ]);
    }

    private function invite(Agency $agency, int $maintenanceRequestId)
    {
        return $this->postJson("/api/agencies/{$agency->id}/service-providers/invite", [
            'email' => 'plombier@example.com',
            'first_name' => 'Demba',
            'last_name' => 'Sow',
            'phone' => '+221770000099',
            'trades' => ['plumbing'],
            'metadata' => ['from_maintenance_request_id' => $maintenanceRequestId],
        ]);
    }

    /**
     * Invitation avec lien profond vers `$mr`, acceptation, téléphone vérifié, puis fin
     * d'onboarding. `$before` s'exécute juste avant la fin d'onboarding.
     *
     * @return array{ServiceProviderProfile, User}
     */
    private function onboardedThrough(Agency $agency, User $admin, MaintenanceRequest $mr, ?callable $before = null): array
    {
        Sanctum::actingAs($admin);
        $this->invite($agency, $mr->id)->assertCreated();
        $invitation = Invitation::query()->where('email', 'plombier@example.com')->firstOrFail();
        // TCK-2610 (ADR-0094 § 7) — l'invité ouvre le lien hors de la session de l'invitant : connecté, il accepterait pour ce compte.
        $this->app['auth']->forgetGuards();
        $this->postJson("/api/invitations/{$invitation->token}/accept", [
            'first_name' => 'Demba',
            'last_name' => 'Sow',
            'password' => 'Secret123!',
        ])->assertOk();

        $sp = ServiceProviderProfile::query()->findOrFail($invitation->invitable_id);
        $provider = User::query()->findOrFail($sp->user_id);
        $provider->forceFill(['phone_verified_at' => now()])->save();

        if ($before !== null) {
            $before($sp);
        }

        Sanctum::actingAs($provider);
        $this->postJson('/api/service-provider/onboard/complete', ['sp_profile_id' => $sp->id, 'maintenance_request_id' => $mr->id])->assertOk();

        return [$sp, $provider];
    }

    private function providerOf(Agency $agency): User
    {
        $user = User::factory()->create();
        $sp = ServiceProviderProfile::factory()->create([
            'user_id' => $user->id,
            'status' => ServiceProviderProfileStatus::Active->value,
        ]);
        ServiceProviderAgencyCollaboration::query()->create([
            'service_provider_profile_id' => $sp->id,
            'agency_id' => $agency->id,
            'status' => CollaborationStatus::Active->value,
            'started_at' => now()->subMonth()->toDateString(),
        ]);

        return $user;
    }
}
