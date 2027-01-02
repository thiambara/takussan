<?php

namespace Tests\Feature\Invitation;

use App\Models\Agency;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Invitation;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Laravel\Sanctum\Sanctum;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

/**
 * TCK-249 — AC2 (new user accept), AC3 (existing user requires login),
 * AC7 (activity log).
 */
class InvitationAcceptTest extends TestCase
{
    use RefreshDatabase;

    public function test_new_user_can_accept_and_user_is_created_and_role_attached(): void
    {
        Mail::fake();
        $agency = Agency::factory()->create();
        $inviter = User::factory()->create();
        $profile = OwnerProfile::factory()->create([
            'agency_id' => $agency->id,
            'status' => OwnerProfileStatus::Draft->value,
            // TCK-278 — draft sans user_id : l'invitation accept patchera
            // le user nouvellement créé sur le profil.
            'user_id' => null,
        ]);

        $invitation = Invitation::factory()->create([
            'email' => 'newbie@example.com',
            'invited_by' => $inviter->id,
            'agency_id' => $agency->id,
            'invitable_type' => OwnerProfile::class,
            'invitable_id' => $profile->id,
            'role' => 'owner',
            'status' => InvitationStatus::Sent->value,
        ]);

        $response = $this->postJson('/api/invitations/'.$invitation->token.'/accept', [
            'first_name' => 'New',
            'last_name' => 'Bie',
            'password' => 'sup3r-secret',
        ]);

        $response->assertStatus(200);

        $invitation->refresh();
        $this->assertSame(InvitationStatus::Accepted, $invitation->status);
        $this->assertNotNull($invitation->accepted_at);

        $created = User::query()->where('email', 'newbie@example.com')->first();
        $this->assertNotNull($created);
        $this->assertSame($created->id, $invitation->invited_user_id);

        // Role attached scoped on agency.
        $this->assertTrue($created->isOwnerAt((int) $agency->id));

        // Profile flipped to active.
        $profile->refresh();
        $this->assertSame(OwnerProfileStatus::Active, $profile->status);
    }

    /** TCK-4102 — la révocation d'un admin passée pendant l'acceptation l'emporte : ni compte, ni rattachement. */
    public function test_une_invitation_revoquee_pendant_l_acceptation_n_est_pas_acceptee(): void
    {
        Mail::fake();
        $agency = Agency::factory()->create();
        $profile = OwnerProfile::factory()->create([
            'agency_id' => $agency->id,
            'status' => OwnerProfileStatus::Draft->value,
            'user_id' => null,
        ]);
        $invitation = Invitation::factory()->create([
            'email' => 'trop-tard@example.com',
            'invited_by' => User::factory()->create()->id,
            'agency_id' => $agency->id,
            'invitable_type' => OwnerProfile::class,
            'invitable_id' => $profile->id,
            'role' => 'owner',
            'status' => InvitationStatus::Sent->value,
        ]);
        OwnerProfile::updating(fn () => Invitation::query()->whereKey($invitation->id)->update(['status' => InvitationStatus::Revoked->value]));

        $this->postJson('/api/invitations/'.$invitation->token.'/accept', [
            'first_name' => 'Trop',
            'last_name' => 'Tard',
            'password' => 'sup3r-secret',
        ])->assertStatus(410)->assertJsonPath('code', 'invitation.token_revoked');

        $this->assertDatabaseMissing('users', ['email' => 'trop-tard@example.com']);
        $this->assertNull($profile->fresh()->user_id);
    }

    public function test_existing_user_returns_401_with_requires_login(): void
    {
        Mail::fake();
        $existing = User::factory()->create(['email' => 'existing@example.com']);
        $inviter = User::factory()->create();
        $agency = Agency::factory()->create();

        $invitation = Invitation::factory()->create([
            'email' => 'existing@example.com',
            'invited_by' => $inviter->id,
            'agency_id' => $agency->id,
            'role' => 'agent',
        ]);

        $response = $this->postJson('/api/invitations/'.$invitation->token.'/accept', []);

        $response->assertStatus(401)
            ->assertJsonPath('requires_login', true)
            // TCK-2727 — l'adresse masquée, comme l'aperçu public : jamais en clair au porteur du jeton.
            ->assertJsonPath('email', 'e•••@example.com')
            // TCK-588 — le relais porte le code et le message localisé de l'ApiError.
            ->assertJsonPath('code', 'invitation.requires_login')
            ->assertJsonPath('message', __('errors.invitation.requires_login'));
    }

    public function test_existing_user_can_accept_when_authenticated(): void
    {
        Mail::fake();
        $agency = Agency::factory()->create();
        $existing = User::factory()->create(['email' => 'auth@example.com']);
        $inviter = User::factory()->create();

        $invitation = Invitation::factory()->create([
            'email' => 'auth@example.com',
            'invited_by' => $inviter->id,
            'agency_id' => $agency->id,
            'role' => 'agent',
        ]);

        Sanctum::actingAs($existing);

        $this->postJson('/api/invitations/'.$invitation->token.'/accept', [])
            ->assertStatus(200);

        $invitation->refresh();
        $this->assertSame(InvitationStatus::Accepted, $invitation->status);
        $this->assertSame($existing->id, $invitation->invited_user_id);
    }

    public function test_expired_token_returns_410(): void
    {
        $invitation = Invitation::factory()->expired()->create();
        $this->postJson('/api/invitations/'.$invitation->token.'/accept', [])
            ->assertStatus(410);
    }

    public function test_unknown_token_returns_404(): void
    {
        $this->postJson('/api/invitations/unknown-token/accept', [])
            ->assertStatus(404);
    }

    public function test_revoked_token_returns_410(): void
    {
        $invitation = Invitation::factory()->revoked()->create();
        $this->postJson('/api/invitations/'.$invitation->token.'/accept', [])
            ->assertStatus(410);
    }

    public function test_activity_log_records_invitation_accepted(): void
    {
        Mail::fake();
        $agency = Agency::factory()->create();
        $invitation = Invitation::factory()->create([
            'email' => 'log-accept@example.com',
            'agency_id' => $agency->id,
            'role' => 'owner',
        ]);

        $this->postJson('/api/invitations/'.$invitation->token.'/accept', [
            'first_name' => 'X',
            'last_name' => 'Y',
            'password' => 'topsecret-1234',
        ])->assertStatus(200);

        $log = Activity::query()->where('event', 'invitation_accepted')->first();
        $this->assertNotNull($log);
    }

    /**
     * TCK-2610 (ADR-0094 § 7) — sans compte qui porte l'e-mail de l'invitation, un appelant connecté accepte pour LUI,
     * aux règles d'`acceptForAuthenticatedUser` : un autre e-mail est refusé. Ce test portait le défaut — titre « rejected »,
     * assertion 200 : la branche « nouveau compte » créait un second compte sous la session d'un autre.
     */
    public function test_authenticated_user_with_mismatched_email_is_rejected(): void
    {
        $other = User::factory()->create(['email' => 'other@example.com']);
        $agency = Agency::factory()->create();
        $invitation = Invitation::factory()->create([
            'email' => 'target@example.com',
            'agency_id' => $agency->id,
            'role' => 'agent',
        ]);

        Sanctum::actingAs($other);

        $this->postJson('/api/invitations/'.$invitation->token.'/accept', [
            'first_name' => 'New',
            'last_name' => 'Person',
        ])->assertStatus(403)->assertJsonPath('code', 'invitation.email_mismatch');

        $this->assertNull(User::query()->where('email', 'target@example.com')->first());
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);
    }
}
