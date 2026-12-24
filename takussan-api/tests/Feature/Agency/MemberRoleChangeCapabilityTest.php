<?php

namespace Tests\Feature\Agency;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-1498 (P116.01) — changer le rôle système d'un membre (`PUT /api/users/{u}/role`,
 * `PUT /api/agencies/{a}/members/{u}/role`) se juge par `team.assign_role`, dans
 * `AgencyPolicy::changeMemberRole`, comme affecter un rôle personnalisé (`AgencyRolePolicy::assign`).
 *
 * Avant : les deux FormRequest reprenaient « être admin de l'agence active » ; un admin dont le rôle
 * retire `team.assign_role` promouvait un agent admin d'agence, un agent qui la porte recevait 403.
 */
class MemberRoleChangeCapabilityTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $agent;

    private User $landlord;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        Notification::fake();

        $this->agency = Agency::factory()->create();
        $this->agent = $this->agencyAgent($this->agency);
        $this->landlord = User::factory()->withOwnerProfile($this->agency)->create();
    }

    private function changeByUserRoute(User $actor): TestResponse
    {
        return $this->actingAsApi($actor)->putJson("/api/users/{$this->agent->id}/role", ['role' => 'agency_admin']);
    }

    private function changeByMemberRoute(User $actor): TestResponse
    {
        return $this->actingAsApi($actor)
            ->putJson("/api/agencies/{$this->agency->id}/members/{$this->landlord->id}/role", ['role' => 'agent']);
    }

    public function test_un_admin_sans_team_assign_role_est_refuse_sur_les_deux_routes(): void
    {
        $admin = $this->adminWithout($this->agency, Capability::TeamAssignRole);

        $this->changeByUserRoute($admin)->assertForbidden();
        $this->changeByMemberRoute($admin)->assertForbidden();

        $this->assertFalse($this->agent->fresh()->isAgencyAdminAt((int) $this->agency->id));
        $this->assertFalse($this->landlord->fresh()->isAgentAt((int) $this->agency->id));
    }

    /**
     * TCK-3507 (P291.05 ; ADR-0031, amendement du 2026-12-24, point 4) — il affecte le rôle d'agent, dont il tient chaque
     * capacité, et non celui d'administrateur, qui lui en ferait accorder qu'il n'a pas. Avant, il nommait un admin.
     */
    public function test_un_agent_qui_porte_team_assign_role_n_affecte_que_ce_qu_il_tient(): void
    {
        $actor = $this->agentWith($this->agency, Capability::TeamAssignRole);

        $this->changeByUserRoute($actor)->assertForbidden()->assertJsonPath('code', 'agency_role.capability_not_held');
        $this->putJson("/api/agencies/{$this->agency->id}/members/{$this->agent->id}/role", ['role' => 'agency_admin'])
            ->assertForbidden()->assertJsonPath('code', 'agency_role.capability_not_held');
        $this->changeByMemberRoute($actor)->assertOk();

        $this->assertFalse($this->agent->fresh()->isAgencyAdminAt((int) $this->agency->id));
        $this->assertTrue($this->landlord->fresh()->isAgentAt((int) $this->agency->id));
    }

    /** TCK-3507 — la route des membres ne refusait pas son auteur, comme `user.role_change_self` le fait sur l'autre. */
    public function test_nul_ne_change_son_propre_role_par_la_route_des_membres(): void
    {
        $admin = $this->agencyAdmin($this->agency);
        $this->agencyAdmin($this->agency);

        $this->actingAsApi($admin)->putJson("/api/agencies/{$this->agency->id}/members/{$admin->id}/role", ['role' => 'agent'])
            ->assertForbidden()->assertJsonPath('code', 'agency_role.own_assignment');
        $this->assertTrue($admin->fresh()->isAgencyAdminAt((int) $this->agency->id));
    }

    public function test_un_agent_sans_la_capacite_est_refuse(): void
    {
        $actor = $this->agencyAgent($this->agency);

        $this->changeByUserRoute($actor)->assertForbidden();
        $this->changeByMemberRoute($actor)->assertForbidden();
    }

    public function test_l_admin_du_role_systeme_garde_le_geste(): void
    {
        $this->changeByUserRoute($this->agencyAdmin($this->agency))->assertOk();
        $this->changeByMemberRoute($this->agencyAdmin($this->agency))->assertOk();
    }

    public function test_l_admin_principal_garde_le_geste_meme_sans_la_capacite(): void
    {
        $principal = $this->adminWithout($this->agency, Capability::TeamAssignRole);
        $this->agency->update(['primary_admin_id' => $principal->id]);

        $this->changeByMemberRoute($principal)->assertOk();
    }

    // TCK-2205 (P227.03) — rattacher un compte comme `agency_admin` se jugeait ici par la même règle.
    // La route est retirée (TCK-2365, P242.01) : inviter un administrateur la garde désormais,
    // éprouvée par `RattachementParInvitationTest`.

    public function test_le_personnel_d_une_autre_agence_est_refuse(): void
    {
        $this->changeByMemberRoute($this->agencyAdmin(Agency::factory()->create()))->assertForbidden();
    }
}
