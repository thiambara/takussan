<?php

namespace Tests\Feature\Billing;

use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\Enums\AgencySubscriptionStatus;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\InvitationStatus;
use App\Models\Invitation;
use App\Models\Plan;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Testing\TestResponse;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P382.01 (TCK-4082) — le quota d'agents de l'offre, affiché au client (« Agents 2 sur 2 »), n'était appliqué nulle part :
 * `QuotaResolver::assertCanAddAgent()` n'avait aucun appelant. Il refuse l'ajout, jamais ce qui existe.
 */
class QuotaDAgentsTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        $this->agency = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agency);
        AgentProfile::query()->where('agency_id', $this->agency->id)->delete();
    }

    private function offre(?int $agents): void
    {
        $plan = Plan::query()->create([
            'code' => 'petite', 'label' => 'Petite', 'monthly_price_xof' => 0, 'platform_fee_pct' => 0, 'trial_days' => 0,
            'limits' => $agents === null ? [] : ['max_agents' => $agents], 'is_active' => true, 'sort_order' => 1,
        ]);
        AgencySubscription::query()->create([
            'agency_id' => $this->agency->id, 'plan_id' => $plan->id, 'status' => AgencySubscriptionStatus::Active,
            'current_period_start' => now(), 'current_period_end' => now()->addMonth(),
        ]);
    }

    private function inviter(string $email): TestResponse
    {
        return $this->actingAsApi($this->admin)->postJson("/api/agencies/{$this->agency->id}/agents/invite", [
            'email' => $email, 'role' => 'agent', 'first_name' => 'Awa', 'last_name' => 'Diop',
        ]);
    }

    public function test_une_equipe_pleine_n_invite_plus_et_garde_ses_agents(): void
    {
        $this->agencyAgent($this->agency);
        $this->agencyAgent($this->agency);
        $this->agencyAgent($this->agency);
        $this->offre(2);

        $this->inviter('a@exemple.test')->assertStatus(422)->assertJsonPath('code', 'quota.agents_exceeded');

        $this->assertSame(0, Invitation::query()->count());
        $this->assertSame(3, AgentProfile::query()->where('agency_id', $this->agency->id)->where('status', AgentProfileStatus::Active)->count());
    }

    public function test_les_invitations_ouvertes_comptent_et_les_expirees_non(): void
    {
        $this->agencyAgent($this->agency);
        $this->offre(2);

        $this->inviter('a@exemple.test')->assertCreated();
        $this->inviter('b@exemple.test')->assertStatus(422)->assertJsonPath('code', 'quota.agents_and_invitations_exceeded');

        Invitation::query()->update(['expires_at' => now()->subDay(), 'status' => InvitationStatus::Expired]);
        $this->inviter('b@exemple.test')->assertCreated();

        // L'expirée ne se rouvre plus : sa place est prise.
        $expiree = Invitation::query()->where('email', 'a@exemple.test')->firstOrFail();
        $this->postJson("/api/invitations/{$expiree->id}/resend")
            ->assertStatus(422)->assertJsonPath('code', 'quota.agents_and_invitations_exceeded');
    }

    public function test_l_invite_lit_que_l_equipe_est_pleine_et_son_lien_reste_ouvert(): void
    {
        $this->offre(1);
        $this->inviter('a@exemple.test')->assertCreated();
        $invitation = Invitation::query()->firstOrFail();
        $collegue = $this->agencyAgent($this->agency);
        $invite = User::factory()->create(['email' => 'a@exemple.test']);

        $this->actingAsApi($invite)->postJson("/api/invitations/{$invitation->token}/accept")
            ->assertStatus(409)->assertJsonPath('code', 'invitation.agency_team_full');
        $this->assertSame(InvitationStatus::Sent, $invitation->refresh()->status);

        $collegue->agentProfiles()->update(['status' => AgentProfileStatus::Inactive]);
        $this->postJson("/api/invitations/{$invitation->token}/accept")->assertSuccessful();
        $this->assertSame(InvitationStatus::Accepted, $invitation->refresh()->status);
    }

    public function test_reactiver_un_agent_et_donner_le_role_d_agent_prennent_une_place(): void
    {
        $suspendu = $this->agencyAgent($this->agency);
        $suspendu->agentProfiles()->update(['status' => AgentProfileStatus::Suspended]);
        $coAdmin = $this->agencyAdmin($this->agency);
        AgentProfile::query()->where('user_id', $coAdmin->id)->delete();
        $this->agencyAgent($this->agency);
        $this->offre(1);

        $this->actingAsApi($this->admin)->postJson("/api/agencies/{$this->agency->id}/team/{$suspendu->id}/reactivate")
            ->assertStatus(422)->assertJsonPath('code', 'quota.agents_exceeded');
        $this->putJson("/api/agencies/{$this->agency->id}/members/{$coAdmin->id}/role", ['role' => 'agent'])
            ->assertStatus(422)->assertJsonPath('code', 'quota.agents_exceeded');
        $this->assertTrue($coAdmin->fresh()->isAgencyAdminAt($this->agency->id));

        Plan::query()->update(['limits' => ['max_agents' => 3]]);
        $this->postJson("/api/agencies/{$this->agency->id}/team/{$suspendu->id}/reactivate")->assertOk();
        $this->putJson("/api/agencies/{$this->agency->id}/members/{$coAdmin->id}/role", ['role' => 'agent'])->assertOk();
    }

    public function test_une_offre_sans_borne_ne_refuse_rien(): void
    {
        $this->agencyAgent($this->agency);
        $this->offre(null);
        $this->inviter('a@exemple.test')->assertCreated();
    }
}
