<?php

namespace Tests\Feature\Invitation;

use App\Mail\InvitationMailable;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\InvitationStatus;
use App\Models\Invitation;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Notifications\RegistrationConfirmationNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FakeSmsRouter;
use Tests\TestCase;

/**
 * Inviter un numéro dont l'indicatif ne reçoit pas nos codes (`sms.otp_allowed_country_codes`). TCK-3857 (P329.01,
 * ADR-0123, amendement du 2026-12-26) : un lien partagé, que seul le code ouvre, n'est ni créé ni renouvelé. TCK-3859
 * (P329.02, ADR-0033, amendement du même jour) : les autres invitations exigent une adresse, et aucun compte ne naît sans
 * voie d'entrée.
 */
class IndicatifNonServiTest extends TestCase
{
    use RefreshDatabase;

    private const ETRANGER = '+33612345678';

    private const SERVI = '+221770009271';

    private const MOT_DE_PASSE = 'sup3r-secret-Pass';

    private Agency $agency;

    private FakeSmsRouter $sms;

    protected function setUp(): void
    {
        parent::setUp();
        config(['auth.phone_login.enabled' => true, 'sms.otp_allowed_country_codes' => ['221']]);
        $this->withoutMiddleware(ThrottleRequests::class);
        Mail::fake();
        $this->sms = FakeSmsRouter::install();
        $this->agency = Agency::factory()->create(['kind' => AgencyKind::Standard]);
        $this->actingAsRole('agency_admin', ['agency_id' => $this->agency->id]);
    }

    public function test_un_lien_partage_vers_un_indicatif_non_servi_n_est_pas_cree(): void
    {
        $reponse = $this->partager(self::ETRANGER)->assertUnprocessable()
            ->assertJsonPath('code', 'invitation.share_country_not_allowed')
            ->assertJsonValidationErrors('phone');

        $this->assertSame($reponse->json('message'), $reponse->json('errors.phone.0'));
        $this->assertSame(0, Invitation::query()->count());
        $this->assertSame(0, AgentProfile::query()->whereNull('user_id')->count());
    }

    public function test_un_lien_partage_vers_un_indicatif_servi_est_cree(): void
    {
        $this->partager(self::SERVI)->assertCreated();
    }

    /** Le refus suit la configuration : il tombe si l'indicatif s'ouvre. */
    public function test_le_refus_tombe_quand_l_indicatif_s_ouvre(): void
    {
        config(['sms.otp_allowed_country_codes' => ['221', '33']]);

        $this->partager(self::ETRANGER)->assertCreated();
    }

    /** Un compte qui a déjà vérifié ce numéro accepte connecté, sans code (ADR-0123 § 4). */
    public function test_un_numero_deja_verifie_par_un_compte_recoit_un_lien_qu_il_peut_accepter(): void
    {
        $compte = User::factory()->create(['phone' => self::ETRANGER, 'phone_verified_at' => now()]);

        $this->partager(self::ETRANGER)->assertCreated();

        $jeton = Invitation::query()->sole()->token;
        $this->actingAs($compte, 'sanctum')->postJson("/api/invitations/{$jeton}/accept")->assertOk();
    }

    /** Un numéro seulement saisi sur un compte ne prouve rien. */
    public function test_un_numero_porte_sans_etre_verifie_ne_leve_pas_le_refus(): void
    {
        User::factory()->create(['phone' => self::ETRANGER, 'phone_verified_at' => null]);

        $this->partager(self::ETRANGER)->assertUnprocessable();
    }

    /** « Repartager » : refusé avant tout changement de jeton, l'ancien lien tient. */
    public function test_un_renouvellement_refuse_laisse_l_ancien_lien_intact(): void
    {
        config(['sms.otp_allowed_country_codes' => ['221', '33']]);
        $this->partager(self::ETRANGER)->assertCreated();
        $invitation = Invitation::query()->sole();
        config(['sms.otp_allowed_country_codes' => ['221']]);

        $this->postJson("/api/invitations/{$invitation->id}/share-link")->assertUnprocessable()
            ->assertJsonPath('code', 'invitation.share_country_not_allowed')
            ->assertJsonValidationErrors('phone');

        $this->assertSame($invitation->getAttributes(), $invitation->fresh()->getAttributes());
        $this->getJson("/api/public/invitations/{$invitation->token}")->assertOk();
    }

    /** @return array<string, array{0: string, 1: array<string, string>}> */
    public static function surfaces(): array
    {
        return [
            'agent' => ['agents', ['role' => 'agent']],
            'bailleur' => ['owners', ['owner_type' => 'individual']],
            'prestataire' => ['service-providers', []],
        ];
    }

    /** @param  array<string, string>  $champs */
    #[DataProvider('surfaces')]
    public function test_inviter_ce_numero_exige_une_adresse_et_l_invitation_part_par_e_mail(string $surface, array $champs): void
    {
        $url = "/api/agencies/{$this->agency->id}/{$surface}/invite";
        $corps = [...$champs, 'first_name' => 'Awa', 'last_name' => 'Ndiaye', 'phone' => self::ETRANGER];

        $this->postJson($url, $corps)->assertUnprocessable()
            ->assertJsonPath('code', 'invitation.email_required_for_country')->assertJsonValidationErrors('email');
        $this->assertSame(0, Invitation::query()->count());
        $this->assertSame([], $this->sms->sent);

        $this->postJson($url, [...$corps, 'email' => 'awa@example.com'])->assertCreated();
        Mail::assertSent(InvitationMailable::class, fn (InvitationMailable $m): bool => $m->hasTo('awa@example.com'));
    }

    /** La fiche client : le destinataire est sa coordonnée, l'adresse se complète sur la fiche. */
    public function test_inviter_le_client_d_une_fiche_a_ce_numero_exige_une_adresse(): void
    {
        $fiche = Customer::factory()->create(['agency_id' => $this->agency->id, 'user_id' => null, 'email' => null, 'phone' => self::ETRANGER]);

        $this->postJson("/api/customers/{$fiche->id}/invite")->assertUnprocessable()
            ->assertJsonPath('code', 'invitation.email_required_for_country');
        $this->assertSame(0, Invitation::query()->count());

        $fiche->update(['email' => 'awa@example.com']);
        $this->postJson("/api/customers/{$fiche->id}/invite")->assertCreated();
        Mail::assertSent(InvitationMailable::class, 1);
    }

    /** Une invitation d'avant la règle, ou d'avant la fermeture de l'indicatif : refusée sans adresse, elle reste ouverte. */
    public function test_un_compte_ne_nait_pas_sans_adresse_avec_ce_numero(): void
    {
        $invitation = $this->invitationParSms(self::ETRANGER);
        $avant = User::query()->count();

        $this->accepter($invitation)->assertUnprocessable()
            ->assertJsonPath('code', 'invitation.email_required')->assertJsonValidationErrors('email');
        $this->accepter($invitation, ['email' => 'pas-une-adresse'])->assertUnprocessable()->assertJsonValidationErrors('email');

        User::factory()->create(['email' => 'prise@example.com']);
        $this->accepter($invitation, ['email' => 'Prise@example.com'])->assertUnprocessable()
            ->assertJsonPath('code', 'invitation.email_taken')->assertJsonValidationErrors('email');

        $this->assertSame($avant + 1, User::query()->count());
        $this->assertSame(InvitationStatus::Sent, $invitation->fresh()->status);
        $this->getJson("/api/public/invitations/{$invitation->token}")->assertOk();
    }

    /** L'adresse saisie n'est prouvée par rien : elle se vérifie, contrairement à celle où le lien est arrivé. */
    public function test_l_adresse_donnee_a_l_acceptation_se_verifie(): void
    {
        Notification::fake();
        $invitation = $this->invitationParSms(self::ETRANGER);

        $this->accepter($invitation, ['email' => ' Awa@Example.com '])->assertOk()->assertJsonPath('data.status', 'accepted');

        $compte = User::query()->where('phone', self::ETRANGER)->sole();
        $this->assertSame('awa@example.com', $compte->email);
        $this->assertNull($compte->email_verified_at);
        Notification::assertSentToTimes($compte, RegistrationConfirmationNotification::class, 1);
    }

    /** Un numéro servi entre par le code : aucune adresse n'est demandée, et celle envoyée n'est pas posée. */
    public function test_un_numero_servi_n_a_pas_besoin_d_adresse(): void
    {
        $this->accepter($this->invitationParSms(self::SERVI), ['email' => 'awa@example.com'])->assertOk();

        $this->assertNull(User::query()->where('phone', self::SERVI)->sole()->email);
    }

    /** @return array<string, array{0: ?string, 1: string}> l'adresse invitée, le numéro invité */
    public static function naissances(): array
    {
        return [
            'par e-mail' => ['awa@example.com', self::ETRANGER],
            'par SMS, indicatif servi' => [null, self::SERVI],
            'par SMS, indicatif non servi' => [null, self::ETRANGER],
        ];
    }

    #[DataProvider('naissances')]
    public function test_tout_compte_ne_d_une_invitation_a_une_voie_de_connexion_ouverte(?string $email, string $phone): void
    {
        $invitation = $this->invitationParSms($phone);
        $invitation->forceFill(['email' => $email])->save();
        if ($this->accepter($invitation)->status() === 422) {
            $this->accepter($invitation, ['email' => 'saisie@example.com'])->assertOk();
        }

        $compte = User::query()->findOrFail($invitation->fresh()->invited_user_id);
        if ($compte->email !== null) {
            $this->postJson('/api/auth/login', ['email' => $compte->email, 'password' => self::MOT_DE_PASSE])
                ->assertOk()->assertJsonPath('user.id', $compte->id);

            return;
        }
        $this->postJson('/api/auth/phone/request-code', ['phone' => $compte->phone])->assertAccepted();
        $this->postJson('/api/auth/phone/verify-code', ['phone' => $compte->phone, 'code' => $this->sms->lastCodeFor($compte->phone)])
            ->assertOk()->assertJsonPath('user.id', $compte->id);
    }

    private function invitationParSms(string $numero): Invitation
    {
        $servis = config('sms.otp_allowed_country_codes');
        config(['sms.otp_allowed_country_codes' => ['221', '33']]);
        $this->postJson("/api/agencies/{$this->agency->id}/owners/invite", [
            'owner_type' => 'individual', 'first_name' => 'Awa', 'last_name' => 'Ndiaye', 'phone' => $numero,
        ])->assertCreated();
        config(['sms.otp_allowed_country_codes' => $servis]);
        $this->app['auth']->forgetGuards();

        return Invitation::query()->sole();
    }

    /** @param  array<string, string>  $champs */
    private function accepter(Invitation $invitation, array $champs = []): TestResponse
    {
        return $this->postJson("/api/invitations/{$invitation->token}/accept", [
            'first_name' => 'Awa', 'last_name' => 'Ndiaye', 'password' => self::MOT_DE_PASSE, ...$champs,
        ]);
    }

    private function partager(string $numero): TestResponse
    {
        return $this->postJson("/api/agencies/{$this->agency->id}/agents/invite", [
            'role' => 'agent', 'first_name' => 'Awa', 'last_name' => 'Ndiaye', 'phone' => $numero, 'delivery' => 'share',
        ]);
    }
}
