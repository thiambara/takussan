<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Enums\AgencyKind;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;

/**
 * TCK-147 — `/api/users` opened to `agency_admin` (auto-scoped to their
 * active profile's agency). `block`/`activate` were opened to `agency_admin`
 * as well, and closed again by TCK-587: blocking an ACCOUNT is the super
 * admin's gesture only (ADR-0031 §2).
 */
class UserAdminAgencyScopeTest extends ApiTestCase
{
    use RefreshDatabase;

    public function test_agency_admin_lists_only_users_with_a_profile_in_active_agency(): void
    {
        $agencyA = Agency::factory()->create();
        $agencyB = Agency::factory()->create();

        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agencyA]);

        // Same-agency users — must appear.
        $sameAgent = User::factory()->create();
        AgentProfile::factory()->create(['user_id' => $sameAgent->id, 'agency_id' => $agencyA->id]);
        $sameOwner = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $sameOwner->id, 'agency_id' => $agencyA->id]);

        // Cross-agency user — must NOT appear.
        $other = User::factory()->create();
        AgentProfile::factory()->create(['user_id' => $other->id, 'agency_id' => $agencyB->id]);

        // No profile at all — must NOT appear.
        $orphan = User::factory()->create(['agency_id' => null]);

        $ids = collect($this->apiGet('/api/users')->assertOk()->json('data'))->pluck('id');

        $this->assertTrue($ids->contains($admin->id));
        $this->assertTrue($ids->contains($sameAgent->id));
        $this->assertTrue($ids->contains($sameOwner->id));
        $this->assertFalse($ids->contains($other->id));
        $this->assertFalse($ids->contains($orphan->id));
    }

    public function test_agency_admin_can_filter_by_role(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        // TCK-278 — le filtre `?filter[role]=agent` interroge désormais la
        // présence d'un `AgentProfile` (et non plus la table spatie `roles`).
        $agentUser = User::factory()->create(['agency_id' => $agency->id]);
        AgentProfile::factory()->create([
            'user_id' => $agentUser->id,
            'agency_id' => $agency->id,
        ]);

        $customerUser = User::factory()->create(['agency_id' => $agency->id]);

        $ids = collect($this->apiGet('/api/users?filter[role]=agent')->assertOk()->json('data'))
            ->pluck('id');

        $this->assertTrue($ids->contains($agentUser->id));
        $this->assertFalse($ids->contains($customerUser->id));
    }

    /** ADR-0144 — la liste de toutes les agences est celle de la console ; `/api/users` reste de `/app`. */
    public function test_super_admin_lists_across_tenants_only_in_the_console(): void
    {
        $this->apiActingAsRole('super_admin');

        $agencyA = Agency::factory()->create();
        $agencyB = Agency::factory()->create();
        $userA = User::factory()->create(['agency_id' => $agencyA->id]);
        $userB = User::factory()->create(['agency_id' => $agencyB->id]);

        $this->apiGet('/api/users')->assertForbidden();

        $ids = collect($this->apiGet('/api/admin/users?per_page=100')->assertOk()->json('data'))->pluck('id');

        $this->assertTrue($ids->contains($userA->id));
        $this->assertTrue($ids->contains($userB->id));
    }

    public function test_role_endpoint_returns_403_with_target_message_when_target_outside_agency(): void
    {
        $agencyA = Agency::factory()->create();
        $agencyB = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agencyA]);

        $target = User::factory()->create(['agency_id' => $agencyB->id]);

        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'agent'])
            ->assertForbidden()
            ->assertJsonPath('code', 'user.not_in_active_agency')
            ->assertJsonPath('message', __('errors.user.not_in_active_agency'));
    }

    public function test_outsider_without_admin_role_cannot_list(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agent', ['agency' => $agency]);

        $this->apiGet('/api/users')->assertForbidden();
    }

    /**
     * TCK-277 — regression: a user holding only an {@see AgencyAdminProfile}
     * (i.e. an agency admin without an Agent/Owner profile, as produced by
     * the host wizard or super-admin onboarding) must appear in the
     * agency-scoped listing. Previously the scope only matched
     * `agentProfiles`/`ownerProfiles`, hiding the founding admin from
     * `/app/agency/team`'s Administrators tab.
     */
    public function test_agency_admin_listing_includes_users_with_only_agency_admin_profile(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        $pureAdmin = User::factory()->create();
        AgencyAdminProfile::factory()->create([
            'user_id' => $pureAdmin->id,
            'agency_id' => $agency->id,
        ]);

        $ids = collect(
            $this->apiGet('/api/users?filter[role]=agency_admin')
                ->assertOk()
                ->json('data')
        )->pluck('id');

        $this->assertTrue(
            $ids->contains($pureAdmin->id),
            'AgencyAdminProfile-only user must appear in the agency-scoped listing.',
        );
    }

    public function test_individual_agency_admin_cannot_list_users(): void
    {
        $agency = Agency::factory()->individual()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        $this->apiGet('/api/users')->assertForbidden();

        $agency->update(['kind' => AgencyKind::Standard]);
        $this->apiGet('/api/users')->assertOk();
    }
}
