<?php

namespace Tests\Feature\Invitation;

use App\Exceptions\ApiError;
use App\Mail\InvitationMailable;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\InvitationStatus;
use App\Models\Invitation;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Services\Invitation\InvitationRenewalRequests;
use App\Services\Invitation\InvitationService;
use App\Services\Notifications\Sms\DeferredSmsGuard;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Mail;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\FakeSmsRouter;

/**
 * P15.01 (TCK-2351, décision du porteur du 2026-10-25) — « inviter le locataire à créer son
 * compte » : un lien à usage unique, et `linkUser()` à l'acceptation.
 *
 * Une fiche saisie par l'agence n'avait jamais de `user_id` : `linkUser()` n'avait d'appelant que
 * l'appariement de la candidature. Sur un bail tiré de cette fiche, « Demander la signature »
 * rendait 422 `lease_signature.tenant_without_account`, et l'espace du locataire restait vide.
 *
 * Le geste réutilise `InvitationService` (rôle `tenant`, cible la fiche) : jeton à usage unique,
 * expiration, relance, révocation, e-mail ou SMS. Le destinataire est la coordonnée de la fiche ; le
 * compte ne se lie qu'à l'acceptation, par qui détient cette coordonnée.
 */
class InvitationDuLocataireTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        config(['auth.phone_login.enabled' => false]);

        $this->agence = Agency::factory()->create();
        $this->agent = $this->agencyAgent($this->agence);
    }

    private function fiche(array $attributes = []): Customer
    {
        return Customer::factory()->create($attributes + [
            'agency_id' => $this->agence->id,
            'added_by_id' => $this->agent->id,
            'user_id' => null,
            'email' => 'Awa@Example.test',
            'phone' => '+221771234567',
        ]);
    }

    private function inviter(Customer $fiche, ?User $par = null): TestResponse
    {
        return $this->actingAsApi($par ?? $this->agent)->postJson("/api/customers/{$fiche->id}/invite");
    }

    public function test_l_agent_invite_la_fiche_a_son_e_mail_et_le_nouveau_compte_s_y_lie_a_l_acceptation(): void
    {
        $fiche = $this->fiche();

        $this->inviter($fiche)->assertCreated()->assertJsonPath('data.role', 'tenant');

        $invitation = Invitation::query()->sole();
        $this->assertSame('awa@example.test', $invitation->email);
        $this->assertSame(Customer::class, $invitation->invitable_type);
        $this->assertSame($fiche->id, $invitation->invitable_id);
        $this->assertSame($this->agence->id, $invitation->agency_id);
        Mail::assertSent(InvitationMailable::class, fn ($m) => $m->hasTo('awa@example.test'));
        $this->assertNull($fiche->refresh()->user_id, 'Le compte ne se lie qu\'à l\'acceptation.');

        $this->app['auth']->forgetGuards();
        $this->postJson("/api/invitations/{$invitation->token}/accept", [
            'first_name' => 'Awa', 'last_name' => 'Diop', 'password' => 'sup3r-secret-Pass',
        ])->assertOk();

        $compte = User::query()->where('email', 'awa@example.test')->sole();
        $this->assertSame($compte->id, $fiche->refresh()->user_id);
        $this->assertSame(InvitationStatus::Accepted, $invitation->refresh()->status);

        $this->postJson("/api/invitations/{$invitation->token}/accept", [])->assertStatus(410);
    }

    public function test_un_compte_existant_connecte_au_meme_e_mail_s_y_lie(): void
    {
        $fiche = $this->fiche();
        $compte = User::factory()->create(['email' => 'awa@example.test']);
        $this->inviter($fiche)->assertCreated();
        $invitation = Invitation::query()->sole();

        $this->actingAsApi($compte)->postJson("/api/invitations/{$invitation->token}/accept", [])->assertOk();

        $this->assertSame($compte->id, $fiche->refresh()->user_id);
    }

    /** Le compte de l'adresse existe : un autre compte connecté ne l'accepte pas à sa place. */
    public function test_un_autre_compte_ne_s_y_lie_pas(): void
    {
        $fiche = $this->fiche();
        $this->inviter($fiche)->assertCreated();
        $invitation = Invitation::query()->sole();
        User::factory()->create(['email' => 'awa@example.test']);
        $intrus = User::factory()->create(['email' => 'intrus@example.test']);

        $this->actingAsApi($intrus)->postJson("/api/invitations/{$invitation->token}/accept", [])->assertUnauthorized();

        $this->assertNull($fiche->refresh()->user_id);
        $this->assertSame(InvitationStatus::Sent, $invitation->refresh()->status);
    }

    public function test_une_fiche_deja_liee_ne_s_invite_pas(): void
    {
        $fiche = $this->fiche(['user_id' => User::factory()->create()->id]);

        $this->inviter($fiche)->assertStatus(409)->assertJsonPath('code', 'customer.invite_already_linked');

        $this->assertSame(0, Invitation::query()->count());
    }

    /**
     * P339.02 (TCK-4009) — la fiche est liée à un compte qui n'est pas celui de l'invité : l'aperçu, le code et l'acceptation
     * disent le lien révoqué, et aucun code ne part. `tenant_already_linked` reste le refus sous verrou.
     */
    public function test_une_fiche_liee_a_un_autre_compte_ferme_le_lien_des_l_apercu(): void
    {
        config(['auth.phone_login.enabled' => true]);
        $sms = FakeSmsRouter::install();
        $fiche = $this->fiche(['email' => null]);
        $this->inviter($fiche)->assertCreated();
        $invitation = Invitation::query()->sole();
        $lue = app(InvitationService::class)->lookupActiveInvitation($invitation->token);
        $smsDeLaNuit = DeferredSmsGuard::forInvitation($invitation);
        $autre = User::factory()->create();
        $fiche->update(['user_id' => $autre->id]);
        $this->assertFalse(app(DeferredSmsGuard::class)->stillValid($smsDeLaNuit));
        $sms->sent = [];
        $this->app['auth']->forgetGuards();
        $lien = "/api/public/invitations/{$invitation->token}";

        $this->getJson($lien)->assertStatus(410)->assertJsonPath('code', 'invitation.token_revoked');
        $this->postJson("{$lien}/code")->assertStatus(410)->assertJsonPath('code', 'invitation.token_revoked');
        $this->postJson("/api/invitations/{$invitation->token}/accept", [
            'first_name' => 'Awa', 'last_name' => 'Diop', 'password' => 'sup3r-secret-Pass',
        ])->assertStatus(410)->assertJsonPath('code', 'invitation.token_revoked');
        $this->assertSame([], $sms->sent);

        // Liée entre la lecture du lien et l'acceptation.
        $invite = User::factory()->create(['phone' => '+221771234567', 'phone_verified_at' => now()]);
        try {
            app(InvitationService::class)->acceptByVerifiedPhone($lue, $invite);
            $this->fail('L\'acceptation aurait dû être refusée.');
        } catch (ApiError $e) {
            $this->assertSame([409, 'invitation.tenant_already_linked'], [$e->getStatusCode(), $e->errorCode]);
        }

        $this->assertSame($autre->id, $fiche->refresh()->user_id);
        $this->assertSame(InvitationStatus::Sent, $invitation->refresh()->status);
    }

    /** P339.02 — liée au compte de l'invité lui-même, par son adresse ou par son numéro : le lien s'ouvre et s'accepte. */
    #[TestWith([['email' => 'awa@example.test'], ['email' => 'AWA@example.test']])]
    #[TestWith([['email' => null], ['phone' => '771234567']])]
    public function test_une_fiche_liee_au_compte_de_l_invite_garde_son_lien_ouvert(array $fiche, array $compte): void
    {
        config(['auth.phone_login.enabled' => true]);
        FakeSmsRouter::install();
        $fiche = $this->fiche($fiche);
        $this->inviter($fiche)->assertCreated();
        $invitation = Invitation::query()->sole();
        $invite = User::factory()->create($compte + ['phone_verified_at' => now()]);
        $fiche->update(['user_id' => $invite->id]);

        $this->getJson("/api/public/invitations/{$invitation->token}")->assertOk();
        $this->actingAsApi($invite)->postJson("/api/invitations/{$invitation->token}/accept", [])->assertOk();

        $this->assertSame(InvitationStatus::Accepted, $invitation->refresh()->status);
    }

    public function test_sans_e_mail_ni_numero_joignable_rien_ne_part(): void
    {
        $sansRien = $this->fiche(['email' => null, 'phone' => null]);
        $this->inviter($sansRien)->assertStatus(422)->assertJsonPath('code', 'customer.invite_no_contact');

        // Drapeau du lien par SMS éteint : le numéro seul ne suffit pas, comme pour le bailleur.
        $numeroSeul = $this->fiche(['email' => null]);
        $this->inviter($numeroSeul)->assertStatus(422)->assertJsonPath('code', 'customer.invite_no_contact');

        $this->assertSame(0, Invitation::query()->count());
    }

    public function test_drapeau_allume_le_numero_seul_part_par_sms(): void
    {
        config(['auth.phone_login.enabled' => true]);
        $fiche = $this->fiche(['email' => null]);

        $this->inviter($fiche)->assertCreated();

        $invitation = Invitation::query()->sole();
        $this->assertNull($invitation->email);
        $this->assertSame('+221771234567', $invitation->phone);
        Mail::assertNothingSent();
    }

    public function test_le_personnel_d_une_autre_agence_et_le_bailleur_n_invitent_pas(): void
    {
        $fiche = $this->fiche();

        $this->inviter($fiche, $this->agencyAgent(Agency::factory()->create()))->assertForbidden();

        $bailleur = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $this->agence->id]);
        $sienne = $this->fiche(['added_by_id' => $bailleur->id, 'email' => 'moussa@example.test']);
        $this->inviter($sienne, $bailleur)->assertForbidden();

        $this->assertSame(0, Invitation::query()->count());
    }

    /** P271.01 (TCK-3259) — la fiche supprimée ferme son invitation, dans la même transaction. */
    public function test_supprimer_la_fiche_revoque_son_invitation_ouverte(): void
    {
        $fiche = $this->fiche();
        $this->inviter($fiche)->assertCreated();
        $invitation = Invitation::query()->sole();
        $this->inviter($this->fiche(['email' => 'autre@example.test', 'phone' => '+221771234568']))->assertCreated();
        $autre = Invitation::query()->latest('id')->first();

        $admin = $this->agencyAdmin($this->agence);
        $this->actingAsApi($admin)->deleteJson("/api/customers/{$fiche->id}")->assertNoContent();

        $this->assertSame(InvitationStatus::Revoked, $invitation->refresh()->status);
        $this->assertNotNull($invitation->revoked_at);
        $this->assertDatabaseHas('activity_log', ['event' => 'invitation_revoked', 'subject_id' => $invitation->id, 'causer_id' => $admin->id]);
        $this->assertSame(InvitationStatus::Sent, $autre->refresh()->status, 'L\'invitation d\'une autre fiche ne bouge pas.');
    }

    /** P271.01 — supprimée hors de la route, ou avant ce correctif : l'invitation restée `sent` ne sert plus. */
    public function test_l_invitation_restee_ouverte_d_une_fiche_supprimee_ne_sert_plus(): void
    {
        $fiche = $this->fiche();
        $this->inviter($fiche)->assertCreated();
        $this->inviter($this->fiche(['email' => 'autre@example.test', 'phone' => '+221771234568']))->assertCreated();
        [$invitation, $autre] = Invitation::query()->orderBy('id')->get()->all();
        $smsDeLaNuit = DeferredSmsGuard::forInvitation($invitation);
        $this->assertTrue(app(DeferredSmsGuard::class)->stillValid($smsDeLaNuit));
        $fiche->delete();

        $this->assertFalse(app(DeferredSmsGuard::class)->stillValid($smsDeLaNuit));
        $rappelees = app(InvitationService::class)->remindPending(now()->addDays(3))->modelKeys();
        $this->assertSame([$autre->id], $rappelees);
        $this->actingAsApi($this->agencyAdmin($this->agence))
            ->postJson("/api/invitations/{$invitation->id}/resend")->assertStatus(422);
        Mail::assertSent(InvitationMailable::class, 3);
        Mail::assertSent(InvitationMailable::class, fn ($m) => $m->hasTo('awa@example.test'));

        $this->app['auth']->forgetGuards();
        $this->getJson("/api/public/invitations/{$invitation->token}")->assertStatus(410)->assertJsonPath('code', 'invitation.token_revoked');
        $this->postJson("/api/invitations/{$invitation->token}/accept", ['first_name' => 'Awa', 'last_name' => 'Diop', 'password' => 'sup3r-secret-Pass'])
            ->assertStatus(410)->assertJsonPath('code', 'invitation.token_revoked');
        $this->getJson("/api/public/invitations/{$autre->token}")->assertOk();
    }

    /** P271.01 — expirée, elle ne ressuscite pas pour une fiche supprimée, et personne n'est prié de la renvoyer. */
    public function test_l_invitation_expiree_d_une_fiche_supprimee_ne_se_renouvelle_pas(): void
    {
        $fiche = $this->fiche();
        $this->inviter($fiche)->assertCreated();
        $invitation = Invitation::query()->sole();
        $invitation->forceFill(['status' => InvitationStatus::Expired, 'expires_at' => now()->subDay()])->save();
        $fiche->delete();

        $admin = $this->agencyAdmin($this->agence);
        $this->assertFalse(app(InvitationRenewalRequests::class)->request($invitation));
        $this->actingAsApi($admin)
            ->postJson("/api/invitations/{$invitation->id}/resend")->assertStatus(422);
        $this->assertSame(InvitationStatus::Expired, $invitation->refresh()->status);
    }
}
