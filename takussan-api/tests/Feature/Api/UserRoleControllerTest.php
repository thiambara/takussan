<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\Capability;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * Tests for the dedicated PUT /api/users/{user}/role endpoint (TCK-014).
 *
 * Separate from UserAdminController — this endpoint is the single source of
 * truth for replacing a user's role (swap profile, not additive).
 */
class UserRoleControllerTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    /**
     * ADR-0144 — la route est de `/app` : le super-admin n'y change le rôle de personne hors de ses propres
     * profils (`apiActingAsRole('super_admin')` lui donne un profil bailleur dans une agence neuve).
     */
    public function test_super_admin_cannot_set_the_role_of_a_user_of_another_agency(): void
    {
        $this->apiActingAsRole('super_admin');

        $targetAgency = Agency::factory()->create();
        $target = User::factory()->create(['agency_id' => $targetAgency->id]);

        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'agent'])
            ->assertForbidden();

        $this->assertFalse($target->fresh()->isAgentAt($targetAgency->id));
    }

    public function test_agency_admin_can_set_role_for_user_in_own_agency(): void
    {
        $agency = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $target = User::factory()->create(['agency_id' => $agency->id]);

        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'agent'])
            ->assertOk();

        $this->assertTrue($target->fresh()->isAgentAt($agency->id));
        $this->assertNotNull($admin);
    }

    public function test_agency_admin_cannot_set_role_for_user_in_another_agency(): void
    {
        $agencyA = Agency::factory()->create();
        $agencyB = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agencyA]);
        $target = User::factory()->create(['agency_id' => $agencyB->id]);

        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'agent'])
            ->assertForbidden();
    }

    public function test_agent_cannot_assign_roles(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agent', ['agency' => $agency]);
        $target = User::factory()->create(['agency_id' => $agency->id]);

        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'customer'])
            ->assertForbidden();
    }

    public function test_customer_cannot_assign_roles(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('customer', ['agency' => $agency]);
        $target = User::factory()->create(['agency_id' => $agency->id]);

        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'agent'])
            ->assertForbidden();
    }

    public function test_agency_admin_cannot_grant_super_admin(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $target = User::factory()->create(['agency_id' => $agency->id]);

        // TCK-600 (ADR-0047 §4) — `super_admin` n'est plus un rôle de cette route, pour personne.
        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'super_admin'])
            ->assertStatus(422);
        $this->assertFalse($target->fresh()->isSuperAdmin());
    }

    public function test_replacing_role_removes_previous_roles(): void
    {
        $agency = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $target = User::factory()->create(['agency_id' => $agency->id]);

        // First assign: agent
        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'agent'])
            ->assertOk();

        // Replace with: owner
        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'owner'])
            ->assertOk();

        $fresh = $target->fresh();
        $this->assertTrue($fresh->isOwnerAt($agency->id));
        $this->assertFalse($fresh->isAgentAt($agency->id));
        $this->assertNotNull($admin);
    }

    public function test_invalid_role_returns_validation_error(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $target = User::factory()->create(['agency_id' => $agency->id]);

        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'hacker'])
            ->assertStatus(422);
    }

    public function test_agency_admin_cannot_change_role_of_user_without_agency(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        // Target has no agency binding (e.g. public customer, orphan user).
        $target = User::factory()->create(['agency_id' => null]);

        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'agent'])
            ->assertForbidden();
    }

    /*
     * TCK-664 (P03.01) — les gardes d'AgencyMemberRemovalService et de TeamMemberSuspensionService
     * s'appliquent au changement de rôle : l'admin principal, le dernier admin, soi-même et un
     * membre non actif sont refusés, et rien n'est écrit.
     */

    public function test_actor_cannot_change_own_role(): void
    {
        $agency = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        AgencyAdminProfile::factory()->create(['agency_id' => $agency->id]);

        $this->apiPut("/api/users/{$admin->id}/role", ['role' => 'agent'])
            ->assertStatus(422)->assertJsonPath('code', 'user.role_change_self');

        $this->assertTrue($admin->fresh()->isAgencyAdminAt($agency->id));
        $this->assertFalse($admin->fresh()->isAgentAt($agency->id));
    }

    public function test_primary_admin_cannot_be_demoted(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $primary = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $primary->id, 'agency_id' => $agency->id]);
        $agency->update(['primary_admin_id' => $primary->id]);

        $this->apiPut("/api/users/{$primary->id}/role", ['role' => 'agent'])
            ->assertStatus(422)->assertJsonPath('code', 'user.role_primary_admin');

        $this->assertTrue($primary->fresh()->isAgencyAdminAt($agency->id));
    }

    /**
     * Le dernier admin se compte sous verrou. ADR-0144 — l'acteur n'est plus le super-admin (hors console, il
     * n'a que ses profils). TCK-3705 — ni un agent qui tient `team.assign_role` : c'est l'administrateur principal,
     * ici sans profil d'administrateur, seul acteur de `/app` admis au geste qui ne soit pas lui-même un admin compté.
     */
    public function test_last_admin_cannot_be_demoted(): void
    {
        $agency = Agency::factory()->create();
        $principal = $this->agentWith($agency, Capability::TeamAssignRole);
        $agency->update(['primary_admin_id' => $principal->id]);
        $this->actingAs($principal, 'sanctum');
        $soleAdmin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $soleAdmin->id, 'agency_id' => $agency->id]);

        $this->apiPut("/api/users/{$soleAdmin->id}/role", ['role' => 'agent'])
            ->assertStatus(422)->assertJsonPath('code', 'user.role_last_admin');

        $this->assertTrue($soleAdmin->fresh()->isAgencyAdminAt($agency->id));
        $this->assertFalse($soleAdmin->fresh()->isAgentAt($agency->id));
    }

    public function test_non_active_member_cannot_change_role(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $suspended = User::factory()->create();
        AgentProfile::factory()->suspended()->create(['user_id' => $suspended->id, 'agency_id' => $agency->id]);

        $this->apiPut("/api/users/{$suspended->id}/role", ['role' => 'agency_admin'])
            ->assertStatus(422)->assertJsonPath('code', 'user.role_member_not_active');

        $this->assertFalse($suspended->fresh()->isAgencyAdminAt($agency->id));
        $this->assertSame(
            AgentProfileStatus::Suspended,
            AgentProfile::query()->where('user_id', $suspended->id)->where('agency_id', $agency->id)->sole()->status,
        );
    }

    /** Versant autorisé : un co-admin qui n'est ni principal, ni le dernier, ni soi se rétrograde. */
    public function test_co_admin_can_be_demoted_when_another_admin_remains(): void
    {
        $agency = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $agency->update(['primary_admin_id' => $admin->id]);
        $coAdmin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $coAdmin->id, 'agency_id' => $agency->id]);

        $this->apiPut("/api/users/{$coAdmin->id}/role", ['role' => 'agent'])->assertOk();

        $this->assertTrue($coAdmin->fresh()->isAgentAt($agency->id));
        $this->assertFalse($coAdmin->fresh()->isAgencyAdminAt($agency->id));
    }
}
