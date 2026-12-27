<?php

namespace Tests\Feature\Invitation;

use App\Models\Agency;
use App\Models\Enums\InvitationStatus;
use App\Models\Invitation;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Invitation\InvitationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Testing\TestResponse;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\SuspensionDAgence;

/**
 * TCK-3609 (P295.08 ; ADR-0048, amendement du 2026-12-25, point 7) — l'invitation d'une agence suspendue n'est ni
 * rappelée, ni ouverte, ni renouvelée ; rien n'est écrit sur elle, et elle ressert si la levée précède l'échéance.
 */
class InvitationDUneAgenceSuspendueTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;
    use SuspensionDAgence;

    private Agency $agence;

    private User $admin;

    private Invitation $invitation;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        $this->agence = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->agence->forceFill(['primary_admin_id' => $this->admin->id])->save();
        $profil = AgentProfile::factory()->create(['agency_id' => $this->agence->id, 'user_id' => null, 'status' => 'draft']);
        $this->invitation = Invitation::factory()->create([
            'email' => 'invite@example.com', 'invited_by' => $this->admin->id, 'agency_id' => $this->agence->id,
            'invitable_type' => AgentProfile::class, 'invitable_id' => $profil->id, 'role' => 'agent',
            'status' => InvitationStatus::Sent->value, 'expires_at' => now()->addDays(InvitationService::DEFAULT_TTL_DAYS),
        ]);
    }

    public function test_suspendue_ni_rappel_ni_ouverture_puis_le_meme_lien_passe_apres_la_levee(): void
    {
        $avant = $this->invitation->fresh()->getAttributes();
        $this->suspendreParLaConsole($this->agence);
        $this->travel(3)->days();

        $this->artisan('invitations:remind')->assertSuccessful();
        $this->assertSuspendue($this->ouvrir());
        $this->assertSuspendue($this->accepter());
        $this->assertSuspendue($this->demanderUnLien());
        $this->assertSame($avant, $this->invitation->fresh()->getAttributes(), 'ni rappelée, ni révoquée, ni prolongée');

        $this->leverParLaConsole($this->agence);
        $this->artisan('invitations:remind')->assertSuccessful();
        $this->assertNotNull($this->invitation->fresh()->last_reminded_at);
        $this->ouvrir()->assertOk();
        $this->accepter()->assertOk();
    }

    public function test_echue_pendant_la_suspension_la_demande_de_lien_attend_la_levee_sans_consommer_sa_borne(): void
    {
        $this->suspendreParLaConsole($this->agence);
        $this->travel(InvitationService::DEFAULT_TTL_DAYS + 1)->days();

        foreach ([InvitationStatus::Sent, InvitationStatus::Expired] as $statut) {
            $this->invitation->forceFill(['status' => $statut])->save();
            $this->assertSuspendue($this->ouvrir());
            $this->assertSuspendue($this->demanderUnLien());
        }
        $this->assertNull(data_get($this->invitation->fresh()->metadata, 'renewal_requested_at'));

        $this->leverParLaConsole($this->agence);
        $this->accepter()->assertStatus(410)->assertJsonPath('code', 'invitation.token_expired');
        $this->demanderUnLien()->assertStatus(202);
        $this->assertNotNull(data_get($this->invitation->fresh()->metadata, 'renewal_requested_at'));
    }

    public function test_une_invitation_revoquee_le_reste(): void
    {
        $this->suspendreParLaConsole($this->agence);
        $this->invitation->forceFill(['status' => InvitationStatus::Revoked, 'revoked_at' => now()])->save();

        $this->ouvrir()->assertStatus(410)->assertJsonPath('code', 'invitation.token_revoked');
    }

    private function ouvrir(): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->getJson("/api/public/invitations/{$this->invitation->token}");
    }

    private function accepter(): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson("/api/invitations/{$this->invitation->token}/accept", ['first_name' => 'Awa', 'last_name' => 'Ndiaye', 'password' => 'Sup3r-secret!']);
    }

    private function demanderUnLien(): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson("/api/public/invitations/{$this->invitation->token}/renewal-request");
    }

    private function assertSuspendue(TestResponse $reponse): void
    {
        $reponse->assertStatus(410)->assertJsonPath('code', 'invitation.token_suspended');
    }
}
