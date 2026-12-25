<?php

namespace Tests\Feature\Api\Permissions;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Enums\RoleDelegationStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\RoleDelegation;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

class RoleDelegationTest extends TestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $primaryAdmin;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();

        // Create roles

        // Create agency and users
        $this->primaryAdmin = User::factory()->withTwoFactor()->create();
        $this->agency = Agency::factory()->create([
            'primary_admin_id' => $this->primaryAdmin->id,
        ]);
        AgencyAdminProfile::factory()->create(['user_id' => $this->primaryAdmin->id, 'agency_id' => $this->agency->id]);

        $this->agent = User::factory()->create(['agency_id' => $this->agency->id]);
    }

    /** @test */
    public function test_admin_creates_delegation_in_future_then_status_is_scheduled(): void
    {
        $this->actingAs($this->primaryAdmin);

        $response = $this->postJson("/api/agencies/{$this->agency->id}/role-delegations", [
            'user_id' => $this->agent->id,
            'role' => 'agency_admin',
            'starts_at' => now()->addDay()->toIso8601String(),
            'ends_at' => now()->addWeek()->toIso8601String(),
            'reason' => 'Vacation coverage',
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.status', 'scheduled');

        $this->assertDatabaseHas('role_delegations', [
            'user_id' => $this->agent->id,
            'agency_id' => $this->agency->id,
            'role' => 'agency_admin',
            'status' => 'scheduled',
        ]);
    }

    /** @test */
    public function test_admin_creates_delegation_immediate_then_status_is_active(): void
    {
        $this->actingAs($this->primaryAdmin);

        $response = $this->postJson("/api/agencies/{$this->agency->id}/role-delegations", [
            'user_id' => $this->agent->id,
            'role' => 'agency_admin',
            'starts_at' => null,
            'ends_at' => now()->addWeek()->toIso8601String(),
        ]);

        $response->assertStatus(201)
            ->assertJsonPath('data.status', 'active');

        // TCK-278 — La délégation enregistre une `RoleDelegation` Active ;
        // le check d'autorisation passe via `hasActiveAgencyDelegation`
        // (cf. MembershipCapabilityResolver), pas par matérialisation
        // d'un AgencyAdminProfile.
        $this->agent->refresh();
        $this->assertTrue($this->agent->hasActiveAgencyDelegation((int) $this->agency->id, 'agency_admin'));
    }

    /**
     * TCK-3645 (P311.06 ; ADR-0031, amendement du 2026-12-23, point 1) — une délégation ne vaut que par un
     * auteur qui est personnel de l'agence : celui qui ne l'est pas n'en crée pas, même s'il tient la
     * capacité ou s'il est administrateur principal. Elle naissait `active` et n'accordait rien.
     */
    public function test_un_auteur_qui_n_est_pas_du_personnel_ne_delegue_pas(): void
    {
        $bailleur = $this->ownerWith($this->agency, Capability::TeamDelegateRole, Capability::PropertiesPublish);
        $principalBailleur = User::factory()->withOwnerProfile($this->agency)->create();
        $this->agency->update(['primary_admin_id' => $principalBailleur->id]);

        foreach ([$bailleur, $principalBailleur] as $auteur) {
            foreach (['agent', 'owner'] as $role) {
                $this->actingAs($auteur)->postJson("/api/agencies/{$this->agency->id}/role-delegations", [
                    'user_id' => $this->agent->id,
                    'role' => $role,
                    'ends_at' => now()->addWeek()->toIso8601String(),
                ])->assertForbidden();
            }
            // Lire et révoquer restent ouverts : il ferme une délégation qu'il voit.
            $this->getJson("/api/agencies/{$this->agency->id}/role-delegations")->assertOk();
        }
        $this->assertSame(0, RoleDelegation::query()->count());
    }

    /** TCK-3645 — tout auteur que la policy admet produit une délégation en vigueur. */
    public function test_toute_delegation_admise_est_en_vigueur(): void
    {
        foreach ([$this->primaryAdmin, $this->agentWith($this->agency, Capability::TeamDelegateRole)] as $auteur) {
            $id = $this->actingAs($auteur)->postJson("/api/agencies/{$this->agency->id}/role-delegations", [
                'user_id' => $this->agent->id,
                'role' => 'agent',
                'ends_at' => now()->addWeek()->toIso8601String(),
            ])->assertCreated()->json('data.id');

            $this->assertTrue(RoleDelegation::query()->enVigueur()->whereKey($id)->exists());
        }
    }

    /** @test */
    public function test_index_returns_paginated_delegations_filtered_by_agency(): void
    {
        // Create delegation
        RoleDelegation::factory()->create([
            'user_id' => $this->agent->id,
            'delegator_id' => $this->primaryAdmin->id,
            'agency_id' => $this->agency->id,
            'role' => 'agency_admin',
        ]);

        // Create another agency with delegation (should not appear)
        $otherAgency = Agency::factory()->create();
        $otherAgent = User::factory()->create(['agency_id' => $otherAgency->id]);
        RoleDelegation::factory()->create([
            'user_id' => $otherAgent->id,
            'delegator_id' => $this->primaryAdmin->id,
            'agency_id' => $otherAgency->id,
            'role' => 'agency_admin',
        ]);

        $this->actingAs($this->primaryAdmin);

        $response = $this->getJson("/api/agencies/{$this->agency->id}/role-delegations");

        $response->assertStatus(200)
            ->assertJsonCount(1, 'data');
    }

    /** @test */
    public function test_index_filterable_by_status_and_user(): void
    {
        RoleDelegation::factory()->create([
            'user_id' => $this->agent->id,
            'delegator_id' => $this->primaryAdmin->id,
            'agency_id' => $this->agency->id,
            'role' => 'agency_admin',
            'status' => RoleDelegationStatus::Active,
        ]);

        $otherAgent = User::factory()->create(['agency_id' => $this->agency->id]);
        RoleDelegation::factory()->create([
            'user_id' => $otherAgent->id,
            'delegator_id' => $this->primaryAdmin->id,
            'agency_id' => $this->agency->id,
            'role' => 'agent',
            'status' => RoleDelegationStatus::Scheduled,
        ]);

        $this->actingAs($this->primaryAdmin);

        // Filter by status
        $response = $this->getJson("/api/agencies/{$this->agency->id}/role-delegations?filter[status]=active");
        $response->assertStatus(200)->assertJsonCount(1, 'data');

        // Filter by user_id
        $response = $this->getJson("/api/agencies/{$this->agency->id}/role-delegations?filter[user_id]={$this->agent->id}");
        $response->assertStatus(200)->assertJsonCount(1, 'data');
    }

    /** @test */
    public function test_admin_can_revoke_active_delegation(): void
    {
        // Create active delegation with role assigned
        $delegation = RoleDelegation::factory()->create([
            'user_id' => $this->agent->id,
            'delegator_id' => $this->primaryAdmin->id,
            'agency_id' => $this->agency->id,
            'role' => 'agency_admin',
            'status' => RoleDelegationStatus::Active,
            'activated_at' => now(),
        ]);

        // Manually assign role via Spatie to simulate active state

        $this->actingAs($this->primaryAdmin);

        $response = $this->deleteJson("/api/agencies/{$this->agency->id}/role-delegations/{$delegation->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.status', 'revoked');

        // Role should be removed
        $this->agent->refresh();
        $this->assertFalse($this->agent->isAgencyAdminAt((int) $this->agency->id));
    }

    /** @test */
    public function test_revoke_idempotent_on_already_revoked(): void
    {
        $delegation = RoleDelegation::factory()->create([
            'user_id' => $this->agent->id,
            'delegator_id' => $this->primaryAdmin->id,
            'agency_id' => $this->agency->id,
            'role' => 'agency_admin',
            'status' => RoleDelegationStatus::Revoked,
            'revoked_at' => now(),
            'revoked_by' => $this->primaryAdmin->id,
        ]);

        $this->actingAs($this->primaryAdmin);

        // First delete
        $response1 = $this->deleteJson("/api/agencies/{$this->agency->id}/role-delegations/{$delegation->id}");
        $response1->assertStatus(200);

        // Second delete (should still return 200 but no change)
        $response2 = $this->deleteJson("/api/agencies/{$this->agency->id}/role-delegations/{$delegation->id}");
        $response2->assertStatus(200);
    }

    /** @test */
    public function test_non_admin_cannot_create_delegation_returns_403(): void
    {
        $regularAgent = User::factory()->create(['agency_id' => $this->agency->id]);

        $this->actingAs($regularAgent);

        $response = $this->postJson("/api/agencies/{$this->agency->id}/role-delegations", [
            'user_id' => $this->agent->id,
            'role' => 'agency_admin',
            'ends_at' => now()->addWeek()->toIso8601String(),
        ]);

        $response->assertStatus(403);
    }

    /** @test */
    public function test_cannot_delegate_super_admin_returns_422(): void
    {
        $this->actingAs($this->primaryAdmin);

        $response = $this->postJson("/api/agencies/{$this->agency->id}/role-delegations", [
            'user_id' => $this->agent->id,
            'role' => 'super_admin', // Not in delegable_roles
            'ends_at' => now()->addWeek()->toIso8601String(),
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['role']);
    }

    /** @test */
    public function test_cannot_self_delegate_returns_422(): void
    {
        $this->actingAs($this->primaryAdmin);

        $response = $this->postJson("/api/agencies/{$this->agency->id}/role-delegations", [
            'user_id' => $this->primaryAdmin->id, // Self
            'role' => 'agency_admin',
            'ends_at' => now()->addWeek()->toIso8601String(),
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);
    }

    /**
     * P188.03 (TCK-1858) — un `user_id` que la règle `integer` refuse rend 422 sur `user_id`, et
     * non 500 : le rappel `after()` ne le passe plus à `User::find()`.
     */
    public function test_un_user_id_non_entier_rend_422_et_non_500(): void
    {
        $this->actingAs($this->primaryAdmin);

        foreach (['abc', '99999999999999999999'] as $userId) {
            $this->postJson("/api/agencies/{$this->agency->id}/role-delegations", [
                'user_id' => $userId,
                'role' => 'agency_admin',
                'ends_at' => now()->addWeek()->toIso8601String(),
            ])->assertStatus(422)->assertJsonValidationErrors(['user_id']);
        }
    }

    /** @test */
    public function test_cannot_delegate_more_than_one_year_returns_422(): void
    {
        $this->actingAs($this->primaryAdmin);

        $response = $this->postJson("/api/agencies/{$this->agency->id}/role-delegations", [
            'user_id' => $this->agent->id,
            'role' => 'agency_admin',
            'ends_at' => now()->addDays(400)->toIso8601String(),
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['ends_at']);
    }

    /** @test */
    public function test_cannot_delegate_to_user_outside_agency_returns_422(): void
    {
        $otherAgency = Agency::factory()->create();
        $userFromOtherAgency = User::factory()->create(['agency_id' => $otherAgency->id]);

        $this->actingAs($this->primaryAdmin);

        $response = $this->postJson("/api/agencies/{$this->agency->id}/role-delegations", [
            'user_id' => $userFromOtherAgency->id,
            'role' => 'agency_admin',
            'ends_at' => now()->addWeek()->toIso8601String(),
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);
    }

    /** @test */
    public function test_beneficiary_can_view_own_delegation_but_not_others(): void
    {
        $beneficiary = User::factory()->create(['agency_id' => $this->agency->id]);

        // Create delegation for beneficiary
        $delegation = RoleDelegation::factory()->create([
            'user_id' => $beneficiary->id,
            'delegator_id' => $this->primaryAdmin->id,
            'agency_id' => $this->agency->id,
            'role' => 'agency_admin',
        ]);

        // Create another delegation for different user
        $otherAgent = User::factory()->create(['agency_id' => $this->agency->id]);
        RoleDelegation::factory()->create([
            'user_id' => $otherAgent->id,
            'delegator_id' => $this->primaryAdmin->id,
            'agency_id' => $this->agency->id,
            'role' => 'agent',
        ]);

        $this->actingAs($beneficiary);

        // Index returns 403 for non-admin
        $response = $this->getJson("/api/agencies/{$this->agency->id}/role-delegations");
        $response->assertStatus(403);
    }

    /** @test */
    public function test_resource_includes_user_delegator_and_translated_labels(): void
    {
        $delegation = RoleDelegation::factory()->create([
            'user_id' => $this->agent->id,
            'delegator_id' => $this->primaryAdmin->id,
            'agency_id' => $this->agency->id,
            'role' => 'agency_admin',
            'status' => RoleDelegationStatus::Active,
        ]);

        $this->actingAs($this->primaryAdmin);

        $response = $this->getJson("/api/agencies/{$this->agency->id}/role-delegations");

        $response->assertStatus(200)
            ->assertJsonPath('data.0.role_label', 'Administrateur d\'agence')
            ->assertJsonPath('data.0.status_label', 'Actif')
            ->assertJsonStructure([
                'data' => [
                    '*' => [
                        'id',
                        'user_id',
                        'user' => ['id', 'first_name', 'last_name', 'email'],
                        'delegator_id',
                        'delegator' => ['id', 'first_name', 'last_name'],
                        'role',
                        'role_label',
                        'status',
                        'status_label',
                    ],
                ],
            ]);
    }
}
