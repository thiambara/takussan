<?php

namespace Tests\Feature\Invitation;

use App\Models\Agency;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\UserStatus;
use App\Models\Invitation;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Invitation\InvitationService;
use App\Services\Notifications\Sms\DeferredSmsGuard;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\FakeSmsRouter;

/**
 * Une invitation et un compte bloqué, des deux côtés : le DESTINATAIRE bloqué ne reçoit rien (TCK-3223, P263.03).
 */
class InvitationEtCompteBloqueTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        $this->agence = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agence);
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

    /** @return array<string, array{UserStatus, bool}> */
    public static function destinataires(): array
    {
        return ['bloqué' => [UserStatus::Blocked, false], 'actif' => [UserStatus::Active, true]];
    }

    #[DataProvider('destinataires')]
    public function test_le_rappel_ne_part_pas_vers_un_compte_bloque(UserStatus $statut, bool $recoit): void
    {
        $compte = User::factory()->create(['email' => 'invite@example.com', 'status' => $statut]);
        $invitation = $this->invitation($this->admin);

        $this->travel(3)->days();
        $this->artisan('invitations:remind')->assertSuccessful();

        Mail::assertOutgoingCount($recoit ? 1 : 0);
        // Rien n'est noté posé : rétabli avant l'échéance, le rappel part au passage suivant.
        $this->assertSame($recoit, $invitation->fresh()->last_reminded_at !== null);

        $compte->forceFill(['status' => UserStatus::Active])->save();
        $this->artisan('invitations:remind')->assertSuccessful();
        Mail::assertOutgoingCount(1);
    }

    public function test_le_rappel_par_sms_ne_part_pas_non_plus(): void
    {
        $sms = FakeSmsRouter::install();
        User::factory()->create(['phone' => '+221771234567', 'phone_verified_at' => now(), 'status' => UserStatus::Blocked]);
        $this->invitation($this->admin, plus: ['email' => null, 'phone' => '+221771234567']);

        $this->travel(3)->days();
        $this->artisan('invitations:remind')->assertSuccessful();

        $this->assertSame([], $sms->sent);
    }

    /** Un SMS d'invitation retenu pour la nuit relit le compte au matin. */
    #[DataProvider('destinataires')]
    public function test_le_sms_retenu_pour_la_nuit_relit_le_compte(UserStatus $statut, bool $recoit): void
    {
        $compte = User::factory()->create(['phone' => '+221771234567', 'phone_verified_at' => now()]);
        $garde = DeferredSmsGuard::forInvitation($this->invitation($this->admin, plus: ['email' => null, 'phone' => '+221771234567']));

        $compte->forceFill(['status' => $statut])->save();

        $this->assertSame($recoit, app(DeferredSmsGuard::class)->stillValid($garde));
    }

    #[DataProvider('destinataires')]
    public function test_la_relance_a_la_main_est_refusee_sans_nommer_le_blocage(UserStatus $statut, bool $recoit): void
    {
        User::factory()->create(['email' => 'invite@example.com', 'status' => $statut]);
        $invitation = $this->invitation($this->admin);
        $this->actingAsApi($this->admin);

        $reponse = $this->postJson("/api/invitations/{$invitation->id}/resend", [], ['Accept-Language' => 'fr']);

        if ($recoit) {
            $reponse->assertOk();
            Mail::assertOutgoingCount(1);

            return;
        }
        $reponse->assertStatus(422)
            ->assertJsonPath('code', 'invitation.recipient_unreachable')
            ->assertJsonPath('message', 'Cette personne ne peut pas être jointe pour le moment.');
        Mail::assertNothingOutgoing();
        $this->assertSame($invitation->token, $invitation->fresh()->token, 'le lien déjà reçu garde son jeton');
    }

    #[DataProvider('destinataires')]
    public function test_une_invitation_neuve_ne_part_pas_vers_un_compte_bloque(UserStatus $statut, bool $recoit): void
    {
        User::factory()->create(['email' => 'invite@example.com', 'status' => $statut]);
        $this->actingAsApi($this->admin);

        $reponse = $this->postJson("/api/agencies/{$this->agence->id}/agents/invite", [
            'email' => 'invite@example.com', 'first_name' => 'Awa', 'last_name' => 'Ndiaye', 'role' => 'agent',
        ]);

        if ($recoit) {
            $reponse->assertCreated();
            Mail::assertOutgoingCount(1);

            return;
        }
        $reponse->assertStatus(422)->assertJsonPath('code', 'invitation.recipient_unreachable');
        Mail::assertNothingOutgoing();
        $this->assertSame([0, 0], [Invitation::query()->count(), AgentProfile::query()->whereNull('user_id')->count()], 'ni invitation, ni brouillon');
    }
}
