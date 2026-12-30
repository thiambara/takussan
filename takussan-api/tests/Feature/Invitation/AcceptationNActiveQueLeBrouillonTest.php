<?php

namespace Tests\Feature\Invitation;

use App\Exceptions\ApiError;
use App\Models\Agency;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\ServiceProviderProfileStatus;
use App\Models\Invitation;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use App\Services\Invitation\InvitationService;
use App\Services\Notifications\Sms\DeferredSmsGuard;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\ApiTestCase;
use Tests\Support\FakeSmsRouter;

/**
 * P208.02 (TCK-2192) — l'acceptation ne fait passer `active` qu'un profil `draft` ; un profil
 * déjà `active` reste tel quel ; un profil suspendu ou inactif fait refuser l'acceptation par un
 * refus nommé (`invitation.profile_unavailable`), l'invitation intacte (décision du porteur du
 * 2026-10-24). La garde vaut sur le chemin générique de l'acceptation et sur le prestataire
 * réutilisé.
 *
 * P339.02 (TCK-4009) — le lien le dit dès l'aperçu (410 `invitation.token_suspended`), sans envoyer de code, et se rouvre
 * quand le profil est rétabli ; `profile_unavailable` reste le refus sous verrou, d'un profil suspendu entre-temps.
 *
 * Avant : `finalizeAccept()` posait `status = active` sur tout profil visé ; l'invitation qui
 * visait le profil suspendu d'un autre compte, dans une autre agence, levait la suspension.
 */
class AcceptationNActiveQueLeBrouillonTest extends ApiTestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        Notification::fake();
    }

    private function invitation(Model $profil, string $role, string $email): Invitation
    {
        return Invitation::factory()->create([
            'email' => $email,
            'invited_by' => User::factory()->create()->id,
            'agency_id' => Agency::factory()->create()->id,
            'invitable_type' => $profil::class,
            'invitable_id' => $profil->getKey(),
            'role' => $role,
            'status' => InvitationStatus::Sent->value,
        ]);
    }

    private function accepterEnCompteNeuf(Invitation $invitation): TestResponse
    {
        return $this->postJson("/api/invitations/{$invitation->token}/accept", [
            'first_name' => 'Awa',
            'last_name' => 'Diop',
            'password' => 'sup3r-secret',
        ]);
    }

    public function test_le_profil_suspendu_d_un_autre_compte_reste_suspendu(): void
    {
        $titulaire = User::factory()->create();
        $profil = AgentProfile::factory()->create([
            'user_id' => $titulaire->id,
            'status' => AgentProfileStatus::Suspended->value,
        ]);
        $invitation = $this->invitation($profil, 'agent', 'tiers@example.com');

        $this->accepterEnCompteNeuf($invitation)
            ->assertStatus(410)
            ->assertJsonPath('code', 'invitation.token_suspended');

        $this->assertSame(AgentProfileStatus::Suspended, $profil->fresh()->status);
        $this->assertSame($titulaire->id, $profil->fresh()->user_id);
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);
        $this->assertDatabaseMissing('users', ['email' => 'tiers@example.com']);
    }

    public function test_un_profil_inactif_fait_refuser_l_acceptation(): void
    {
        $profil = AgentProfile::factory()->create([
            'user_id' => null,
            'status' => AgentProfileStatus::Inactive->value,
        ]);
        $invitation = $this->invitation($profil, 'agent', 'inactif@example.com');

        $this->accepterEnCompteNeuf($invitation)->assertStatus(410);

        $this->assertSame(AgentProfileStatus::Inactive, $profil->fresh()->status);
        $this->assertNull($profil->fresh()->user_id);
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);
    }

    public function test_un_bailleur_bloque_fait_refuser_l_acceptation(): void
    {
        $profil = OwnerProfile::factory()->create([
            'user_id' => null,
            'status' => OwnerProfileStatus::Blocked->value,
        ]);
        $invitation = $this->invitation($profil, 'owner', 'bloque@example.com');

        $this->accepterEnCompteNeuf($invitation)->assertStatus(410);

        $this->assertSame(OwnerProfileStatus::Blocked, $profil->fresh()->status);
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);
    }

    public function test_le_prestataire_reutilise_suspendu_fait_refuser_l_acceptation(): void
    {
        $prestataire = User::factory()->create(['email' => 'presta@example.com']);
        $profil = ServiceProviderProfile::factory()->create([
            'user_id' => $prestataire->id,
            'status' => ServiceProviderProfileStatus::Suspended->value,
        ]);
        $invitation = $this->invitation($profil, 'service_provider', $prestataire->email);

        $this->actingAsApi($prestataire)
            ->postJson("/api/invitations/{$invitation->token}/accept")
            ->assertStatus(410)
            ->assertJsonPath('code', 'invitation.token_suspended');

        $this->assertSame(ServiceProviderProfileStatus::Suspended, $profil->fresh()->status);
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);
        $this->assertDatabaseMissing('service_provider_agency_collaborations', [
            'service_provider_profile_id' => $profil->id,
            'agency_id' => $invitation->agency_id,
        ]);
    }

    public function test_temoin_un_profil_deja_actif_reste_actif_et_l_acceptation_passe(): void
    {
        $prestataire = User::factory()->create(['email' => 'actif@example.com']);
        $profil = ServiceProviderProfile::factory()->create([
            'user_id' => $prestataire->id,
            'status' => ServiceProviderProfileStatus::Active->value,
        ]);
        $invitation = $this->invitation($profil, 'service_provider', $prestataire->email);

        $this->actingAsApi($prestataire)
            ->postJson("/api/invitations/{$invitation->token}/accept")
            ->assertOk();

        $this->assertSame(ServiceProviderProfileStatus::Active, $profil->fresh()->status);
        $this->assertSame(InvitationStatus::Accepted, $invitation->fresh()->status);
    }

    public function test_temoin_le_brouillon_passe_actif(): void
    {
        $profil = AgentProfile::factory()->create([
            'user_id' => null,
            'status' => AgentProfileStatus::Draft->value,
        ]);
        $invitation = $this->invitation($profil, 'agent', 'brouillon@example.com');

        $this->accepterEnCompteNeuf($invitation)->assertOk();

        $this->assertSame(AgentProfileStatus::Active, $profil->fresh()->status);
        $this->assertNotNull($profil->fresh()->user_id);
    }

    /** @param  class-string<AgentProfile|OwnerProfile>  $classe */
    #[TestWith([AgentProfile::class, 'agent', 'suspended'])]
    #[TestWith([OwnerProfile::class, 'owner', 'blocked'])]
    public function test_un_profil_ferme_se_dit_a_l_apercu_sans_code_et_le_lien_se_rouvre(string $classe, string $role, string $ferme): void
    {
        config(['auth.phone_login.enabled' => true]);
        $sms = FakeSmsRouter::install();
        $profil = $classe::factory()->create(['user_id' => null, 'status' => $ferme]);
        $invitation = $this->invitation($profil, $role, 'invite@example.com');
        $invitation->forceFill(['email' => null, 'phone' => '+221770009710'])->save();
        $lien = "/api/public/invitations/{$invitation->token}";

        $this->getJson($lien)->assertStatus(410)->assertJsonPath('code', 'invitation.token_suspended');
        $this->postJson("{$lien}/code")->assertStatus(410)->assertJsonPath('code', 'invitation.token_suspended');
        $this->assertSame([], $sms->sent);
        $smsDeLaNuit = DeferredSmsGuard::forInvitation($invitation);
        $this->assertFalse(app(DeferredSmsGuard::class)->stillValid($smsDeLaNuit));

        $profil->forceFill(['status' => 'draft'])->save();
        $this->assertTrue(app(DeferredSmsGuard::class)->stillValid($smsDeLaNuit));
        $this->getJson($lien)->assertOk();
        $this->postJson("{$lien}/code")->assertStatus(202);
        $this->assertCount(1, $sms->sentTo('+221770009710'));
    }

    /** Suspendu entre la lecture du lien et l'acceptation : le contrôle sous verrou refuse encore. */
    public function test_un_profil_suspendu_apres_la_lecture_du_lien_est_refuse_sous_verrou(): void
    {
        $profil = AgentProfile::factory()->create(['user_id' => null, 'status' => AgentProfileStatus::Draft->value]);
        $invitation = $this->invitation($profil, 'agent', 'course@example.com');
        $lue = app(InvitationService::class)->lookupActiveInvitation($invitation->token);
        $profil->forceFill(['status' => AgentProfileStatus::Suspended->value])->save();

        try {
            app(InvitationService::class)->acceptByVerifiedPhone($lue, User::factory()->create(['email' => 'course@example.com']));
            $this->fail('L\'acceptation aurait dû être refusée.');
        } catch (ApiError $e) {
            $this->assertSame([409, 'invitation.profile_unavailable'], [$e->getStatusCode(), $e->errorCode]);
        }

        $this->assertSame(AgentProfileStatus::Suspended, $profil->fresh()->status);
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);
    }
}
