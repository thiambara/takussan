<?php

namespace Tests\Feature\Invitation;

use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Enums\InvitationStatus;
use App\Models\Invitation;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Invitation\InvitationService;
use App\Services\Notifications\Sms\DeferredSmsGuard;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Testing\TestResponse;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P275.06 (TCK-3339) — les invitations d'équipe d'un membre suspendu ou retiré de l'agence sont bloquées, comme celles
 * d'un compte bloqué (TCK-3225). La réactivation les rouvre ; au retrait, elles se reprennent ou se révoquent, et
 * l'agence peut encore reprendre plus tard celles laissées sans choix.
 */
class InvitationDUnMembreEcarteTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    private User $emetteur;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        $this->agence = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->emetteur = $this->agencyAdmin($this->agence);
        foreach ([$this->admin, $this->emetteur] as $user) {
            $user->forceFill(['two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET])->save();
        }
    }

    private function invitation(User $emetteur, string $email = 'invite@example.com', array $plus = []): Invitation
    {
        $profil = AgentProfile::factory()->create(['agency_id' => $this->agence->id, 'user_id' => null, 'status' => 'draft']);

        return Invitation::factory()->create($plus + [
            'email' => $email,
            'invited_by' => $emetteur->id,
            'agency_id' => $this->agence->id,
            'invitable_type' => AgentProfile::class,
            'invitable_id' => $profil->id,
            'role' => 'agent',
            'status' => InvitationStatus::Sent->value,
            'expires_at' => now()->addDays(InvitationService::DEFAULT_TTL_DAYS),
        ]);
    }

    private function geste(string $geste): void
    {
        $this->actingAsApi($this->admin)
            ->postJson("/api/agencies/{$this->agence->id}/team/{$this->emetteur->id}/{$geste}")->assertSuccessful();
    }

    /** @param array<string, mixed> $corps */
    private function retirer(array $corps = [], ?User $par = null): TestResponse
    {
        return $this->actingAsApi($par ?? $this->admin)
            ->deleteJson("/api/agencies/{$this->agence->id}/members/{$this->emetteur->id}", $corps);
    }

    private function accepter(Invitation $invitation): TestResponse
    {
        $this->app['auth']->forgetGuards();

        return $this->postJson("/api/invitations/{$invitation->fresh()->token}/accept", ['first_name' => 'Awa', 'last_name' => 'Ndiaye', 'password' => 'Sup3r-secret!']);
    }

    private function assertBloquee(Invitation $invitation): void
    {
        $this->accepter($invitation)->assertStatus(410)->assertJsonPath('code', 'invitation.token_suspended');
        $this->getJson("/api/public/invitations/{$invitation->fresh()->token}")->assertStatus(410)->assertJsonPath('code', 'invitation.token_suspended');
        $this->assertFalse(app(DeferredSmsGuard::class)->stillValid(DeferredSmsGuard::forInvitation($invitation->fresh())));
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);
    }

    private function rappels(): int
    {
        $this->artisan('invitations:remind')->assertSuccessful();

        return Invitation::query()->whereNotNull('last_reminded_at')->count();
    }

    public function test_suspendu_ses_invitations_sont_bloquees_et_la_reactivation_les_rouvre(): void
    {
        $invitation = $this->invitation($this->emetteur);
        $this->geste('suspend');

        $this->assertBloquee($invitation);
        $this->travel(3)->days();
        $this->assertSame(0, $this->rappels());
        $this->actingAsApi($this->admin)->postJson("/api/invitations/{$invitation->id}/resend")
            ->assertStatus(409)->assertJsonPath('code', 'invitation.suspended');

        $this->geste('reactivate');
        $this->assertSame(1, $this->rappels());
        $this->accepter($invitation)->assertOk();
    }

    public function test_temoin_les_invitations_d_un_collegue_actif_et_d_une_autre_agence_vivent(): void
    {
        $temoin = $this->invitation($this->admin);
        $ailleurs = Agency::factory()->create();
        $this->materializeRoleProfile($this->emetteur, 'agency_admin', $ailleurs);
        $autre = $this->invitation($this->emetteur, 'ailleurs@example.com', ['agency_id' => $ailleurs->id]);
        $this->geste('suspend');

        $this->travel(3)->days();
        $this->assertSame(2, $this->rappels());
        $this->accepter($temoin)->assertOk();
        $this->assertFalse($autre->fresh()->estSuspendue());
    }

    /** L'invitation d'un opérateur, jamais membre de l'agence, n'est pas celle d'un membre écarté. */
    public function test_un_emetteur_qui_n_a_jamais_ete_membre_ne_bloque_rien(): void
    {
        $this->assertFalse($this->invitation(User::factory()->create())->estSuspendue());
    }

    public function test_le_retrait_sans_choix_la_laisse_bloquee_et_l_agence_peut_la_reprendre(): void
    {
        $invitation = $this->invitation($this->emetteur);
        $jeton = $invitation->token;
        $this->retirer()->assertOk()->assertJsonPath('data.traces.invitations_taken_over', 0);

        $this->assertBloquee($invitation);
        $this->travel(3)->days();
        $this->assertSame(0, $this->rappels());

        // « Relancer » la reprend au nom de celui qui relance.
        $this->actingAsApi($this->admin)->postJson("/api/invitations/{$invitation->id}/resend")->assertOk();
        $this->assertSame($this->admin->id, (int) $invitation->fresh()->invited_by);
        $this->assertNotSame($jeton, $invitation->fresh()->token);
        $this->assertSame(1, Activity::query()->where('event', 'invitation_taken_over')->count());
        $this->accepter($invitation)->assertOk();
    }

    public function test_le_retrait_les_montre_et_les_reprend_au_nom_de_celui_qui_retire(): void
    {
        $invitation = $this->invitation($this->emetteur);
        $this->invitation($this->admin, 'collegue@example.com');
        $this->invitation($this->emetteur, 'echue@example.com', ['expires_at' => now()->subDay()]);
        $this->invitation($this->emetteur, 'bailleur@example.com', ['role' => 'owner']);
        $jeton = $invitation->token;

        $this->actingAsApi($this->admin)
            ->getJson("/api/agencies/{$this->agence->id}/members/{$this->emetteur->id}/portfolio")
            ->assertOk()
            ->assertJsonPath('data.traces.open_invitations', 1)
            ->assertJsonPath('data.traces.can_take_over_invitations', true)
            ->assertJsonPath('data.traces.can_revoke_invitations', true);

        $this->retirer(['open_invitations' => 'take_over'])->assertOk()
            ->assertJsonPath('data.traces.invitations_taken_over', 1)
            ->assertJsonPath('data.traces.invitations_revoked', 0);

        $this->assertSame($this->admin->id, (int) $invitation->fresh()->invited_by);
        $this->assertSame($jeton, $invitation->fresh()->token, 'le lien déjà envoyé marche encore');
        $this->accepter($invitation)->assertOk();
    }

    public function test_le_retrait_les_revoque(): void
    {
        $invitation = $this->invitation($this->emetteur);
        $collegue = $this->invitation($this->admin, 'collegue@example.com');

        $this->retirer(['open_invitations' => 'revoke'])->assertOk()->assertJsonPath('data.traces.invitations_revoked', 1);

        $this->assertSame(InvitationStatus::Revoked, $invitation->fresh()->status);
        $this->assertSame(InvitationStatus::Sent, $collegue->fresh()->status);
        $this->accepter($invitation)->assertStatus(410)->assertJsonPath('code', 'invitation.token_revoked');
    }

    public function test_la_passation_les_reprend_aussi(): void
    {
        $invitation = $this->invitation($this->emetteur);

        $this->actingAsApi($this->admin)
            ->postJson("/api/agencies/{$this->agence->id}/members/{$this->emetteur->id}/handover", [
                'successor_id' => $this->admin->id, 'remove_after' => true, 'open_invitations' => 'take_over',
            ])->assertOk()->assertJsonPath('data.traces.invitations_taken_over', 1);

        $this->assertSame($this->admin->id, (int) $invitation->fresh()->invited_by);
    }

    /** Reprendre, c'est inviter : l'invitation d'un administrateur demande `team.assign_role`, comme à l'émission. */
    public function test_qui_ne_pourrait_pas_l_emettre_ne_la_reprend_pas(): void
    {
        $invitation = $this->invitation($this->emetteur, plus: ['role' => 'agency_admin']);
        $role = AgencyRole::factory()->ofType(AgencyRoleBaseType::AgencyAdmin)
            ->withCapabilities([Capability::TeamRemove, Capability::TeamInvite])
            ->create(['agency_id' => $this->agence->id]);
        AgencyAdminProfile::query()->where('user_id', $this->admin->id)->update(['agency_role_id' => $role->id]);
        $sansLeDroit = $this->admin->fresh();
        $this->agencyAdmin($this->agence); // un autre gère encore les rôles : sans lui, l'émetteur ne se retire pas (TCK-3727)

        $this->actingAsApi($sansLeDroit)
            ->getJson("/api/agencies/{$this->agence->id}/members/{$this->emetteur->id}/portfolio")->assertOk()
            ->assertJsonPath('data.traces.can_take_over_invitations', false)
            ->assertJsonPath('data.traces.can_revoke_invitations', true);
        $this->retirer(['open_invitations' => 'take_over'], $sansLeDroit)->assertForbidden();
        $this->assertTrue(AgencyAdminProfile::query()->where('user_id', $this->emetteur->id)->exists(), 'le retrait est annulé avec le reste');

        $this->retirer([], $sansLeDroit)->assertOk();
        $this->actingAsApi($sansLeDroit)->postJson("/api/invitations/{$invitation->id}/resend")->assertForbidden();
        $this->assertSame($this->emetteur->id, (int) $invitation->fresh()->invited_by);
    }

    public function test_un_choix_inconnu_est_refuse(): void
    {
        $this->retirer(['open_invitations' => 'garder'])->assertStatus(422)->assertJsonValidationErrorFor('open_invitations');
    }
}
