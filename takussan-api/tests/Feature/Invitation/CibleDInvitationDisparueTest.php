<?php

namespace Tests\Feature\Invitation;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\ServiceProviderProfileStatus;
use App\Models\Invitation;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use App\Notifications\InvitationAcceptedNotification;
use App\Services\Invitation\InvitationService;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P271.04 (TCK-3315, décision du porteur du 2026-12-23) — une invitation dont la cible (profil brouillon ou fiche client)
 * n'existe plus vaut révoquée : elle ne crée plus un compte membre de rien. La cooptation d'un super-admin n'a pas de cible.
 * Le détail de la fiche client reste à {@see InvitationDuLocataireTest}.
 */
class CibleDInvitationDisparueTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        Notification::fake();
        $this->agence = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agence);
    }

    private function cible(string $role): Model
    {
        $commun = ['user_id' => null, 'agency_id' => $this->agence->id];

        return match (InvitationService::INVITABLE_TYPE_BY_ROLE[$role]) {
            AgentProfile::class => AgentProfile::factory()->create($commun + ['status' => AgentProfileStatus::Draft->value]),
            OwnerProfile::class => OwnerProfile::factory()->create($commun + ['status' => OwnerProfileStatus::Draft->value]),
            ServiceProviderProfile::class => ServiceProviderProfile::factory()->create(['user_id' => null, 'status' => ServiceProviderProfileStatus::Draft->value]),
            Customer::class => Customer::factory()->create($commun + ['added_by_id' => $this->admin->id]),
        };
    }

    private function invitation(string $role, ?Model $cible): Invitation
    {
        return Invitation::factory()->create([
            'email' => 'awa@example.test',
            'invited_by' => $this->admin->id,
            'agency_id' => $cible === null ? null : $this->agence->id,
            'invitable_type' => $cible === null ? null : $cible::class,
            'invitable_id' => $cible?->getKey(),
            'role' => $role,
        ]);
    }

    private function accepter(Invitation $invitation): TestResponse
    {
        return $this->postJson("/api/invitations/{$invitation->token}/accept", [
            'first_name' => 'Awa', 'last_name' => 'Diop', 'password' => 'sup3r-secret-Pass',
        ]);
    }

    private function assertRefuseeSansCompte(Invitation $invitation): void
    {
        $this->accepter($invitation)->assertStatus(410)->assertJsonPath('code', 'invitation.token_revoked');
        $this->assertDatabaseMissing('users', ['email' => 'awa@example.test']);
        $this->assertNotSame(InvitationStatus::Accepted, $invitation->fresh()->status);
        Notification::assertNotSentTo($this->admin, InvitationAcceptedNotification::class);
    }

    /** @return array<string, array{0: string}> chaque rôle qui a une cible */
    public static function rolesACible(): array
    {
        $roles = array_keys(InvitationService::INVITABLE_TYPE_BY_ROLE);

        return array_combine($roles, array_map(fn (string $role) => [$role], $roles));
    }

    #[DataProvider('rolesACible')]
    public function test_cible_supprimee_l_invitation_ne_sert_plus_et_ne_cree_aucun_compte(string $role): void
    {
        $cible = $this->cible($role);
        $invitation = $this->invitation($role, $cible);
        $this->getJson("/api/public/invitations/{$invitation->token}")->assertOk();
        $cible->delete();

        $this->getJson("/api/public/invitations/{$invitation->token}")->assertStatus(410)->assertJsonPath('code', 'invitation.token_revoked');
        $this->assertRefuseeSansCompte($invitation);
        $this->assertSame([], app(InvitationService::class)->remindPending(now()->addDays(3))->modelKeys());
        $this->actingAsApi($this->admin)->postJson("/api/invitations/{$invitation->id}/resend")->assertStatus(422);
        Mail::assertNothingSent();
    }

    /** Supprimée pendant l'acceptation : la cible est relue dans la transaction, qui défait le compte. */
    #[DataProvider('rolesACible')]
    public function test_cible_supprimee_pendant_l_acceptation_defait_le_compte(string $role): void
    {
        $cible = $this->cible($role);
        $invitation = $this->invitation($role, $cible);
        User::created(function (User $compte) use ($cible): void {
            if ($compte->email === 'awa@example.test') {
                $cible->delete();
            }
        });

        $this->assertRefuseeSansCompte($invitation);
    }

    #[DataProvider('rolesACible')]
    public function test_cible_presente_l_invitation_s_accepte(string $role): void
    {
        $invitation = $this->invitation($role, $this->cible($role));

        $this->accepter($invitation)->assertOk();
        $this->assertDatabaseHas('users', ['email' => 'awa@example.test']);
        $this->assertSame(InvitationStatus::Accepted, $invitation->fresh()->status);
    }

    public function test_la_cooptation_d_un_super_admin_n_a_pas_de_cible_et_s_accepte(): void
    {
        $invitation = $this->invitation('super_admin', null);

        $this->accepter($invitation)->assertOk();
        $this->assertSame(InvitationStatus::Accepted, $invitation->fresh()->status);
    }

    public function test_supprimer_un_agent_invite_revoque_son_invitation_ouverte(): void
    {
        $cible = $this->cible('agent');
        $invitation = $this->invitation('agent', $cible);
        $autre = Invitation::factory()->create([
            'invited_by' => $this->admin->id, 'agency_id' => $this->agence->id, 'role' => 'agent',
            'invitable_type' => AgentProfile::class, 'invitable_id' => $this->cible('agent')->getKey(),
        ]);

        $this->actingAsApi($this->admin)->deleteJson("/api/profiles/{$cible->getKey()}")->assertNoContent();

        $this->assertSoftDeleted($cible);
        $this->assertSame(InvitationStatus::Revoked, $invitation->fresh()->status);
        $this->assertDatabaseHas('activity_log', ['event' => 'invitation_revoked', 'subject_id' => $invitation->id, 'causer_id' => $this->admin->id]);
        $this->assertSame(InvitationStatus::Sent, $autre->fresh()->status, 'L\'invitation d\'un autre profil ne bouge pas.');
        $this->app['auth']->forgetGuards();
        $this->assertRefuseeSansCompte($invitation);
    }
}
