<?php

namespace Tests\Feature\Invitation;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\InvitationStatus;
use App\Models\Invitation;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Services\Invitation\InvitationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Testing\TestResponse;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P318.08 (TCK-3736 ; ADR-0048, amendement du 2026-12-25) — l'agence est fermée et n'a plus de personnel : l'invitation
 * d'un bailleur attend sa réouverture, celle d'un membre de l'équipe passe.
 */
class InvitationDUneAgenceFermeeTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        $this->agence = Agency::factory()->create();
    }

    public function test_l_invitation_d_un_bailleur_attend_la_reouverture(): void
    {
        $invitation = $this->inviter(OwnerProfile::class, 'owner');
        $avant = $invitation->fresh()->getAttributes();
        $this->statut(AgencyStatus::Inactive);
        $this->travel(3)->days();

        $this->artisan('invitations:remind')->assertSuccessful();
        foreach ([$this->ouvrir($invitation), $this->accepter($invitation), $this->demanderUnLien($invitation)] as $reponse) {
            $reponse->assertStatus(410)->assertJsonPath('code', 'invitation.token_suspended');
        }
        $this->assertSame($avant, $invitation->fresh()->getAttributes(), 'ni rappelée, ni révoquée, ni prolongée');

        $this->statut(AgencyStatus::Active);
        $this->artisan('invitations:remind')->assertSuccessful();
        $this->assertNotNull($invitation->fresh()->last_reminded_at);
        $this->accepter($invitation)->assertOk();
    }

    public function test_echue_pendant_la_fermeture_elle_n_invite_pas_a_demander_un_lien(): void
    {
        $invitation = $this->inviter(OwnerProfile::class, 'owner');
        $this->statut(AgencyStatus::Inactive);
        $this->travel(InvitationService::DEFAULT_TTL_DAYS + 1)->days();

        $this->demanderUnLien($invitation)->assertStatus(410)->assertJsonPath('code', 'invitation.token_suspended');
        $this->assertNull(data_get($invitation->fresh()->metadata, 'renewal_requested_at'));
    }

    public function test_l_invitation_d_equipe_envoyee_par_la_plateforme_s_accepte(): void
    {
        $invitation = $this->inviter(AgentProfile::class, 'agent');
        $this->statut(AgencyStatus::Inactive);

        $this->ouvrir($invitation)->assertOk();
        $this->accepter($invitation)->assertOk();
    }

    public function test_avec_du_personnel_l_agence_inactive_accueille_encore_un_bailleur(): void
    {
        $this->agencyAgent($this->agence);
        $invitation = $this->inviter(OwnerProfile::class, 'owner');
        $this->statut(AgencyStatus::Inactive);

        $this->accepter($invitation)->assertOk();
    }

    /** @param  class-string<OwnerProfile|AgentProfile>  $profil */
    private function inviter(string $profil, string $role): Invitation
    {
        $cible = $profil::factory()->create(['agency_id' => $this->agence->id, 'user_id' => null, 'status' => 'draft']);

        return Invitation::factory()->create([
            'email' => 'invite@example.com', 'invited_by' => User::factory()->create()->id, 'agency_id' => $this->agence->id,
            'invitable_type' => $profil, 'invitable_id' => $cible->id, 'role' => $role,
            'status' => InvitationStatus::Sent->value, 'expires_at' => now()->addDays(InvitationService::DEFAULT_TTL_DAYS),
        ]);
    }

    private function statut(AgencyStatus $statut): void
    {
        $this->agence->forceFill(['status' => $statut])->save();
    }

    private function ouvrir(Invitation $invitation): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->getJson("/api/public/invitations/{$invitation->token}");
    }

    private function accepter(Invitation $invitation): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson("/api/invitations/{$invitation->token}/accept", ['first_name' => 'Awa', 'last_name' => 'Ndiaye', 'password' => 'Sup3r-secret!']);
    }

    private function demanderUnLien(Invitation $invitation): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson("/api/public/invitations/{$invitation->token}/renewal-request");
    }
}
