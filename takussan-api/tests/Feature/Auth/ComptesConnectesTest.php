<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use App\Notifications\LinkedAccountCodeNotification;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use PragmaRX\Google2FA\Google2FA;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\FakeSmsRouter;
use Tests\Support\RetourDuFournisseur;
use Tests\TestCase;

/** P296.06 (TCK-3602, ADR-0033) — « Comptes connectés » : voir, lier et détacher Google et Facebook, sous preuve. */
class ComptesConnectesTest extends TestCase
{
    use RefreshDatabase;
    use RetourDuFournisseur;

    private const URL = '/api/auth/me/linked-accounts';

    private const MOT_DE_PASSE = ['current_password' => 'bon-mot-de-passe'];

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(ThrottleRequests::class);
        config(['auth.phone_login.enabled' => true]);
        $this->configurerLeFournisseur('google');
        $this->configurerLeFournisseur('facebook');
    }

    /** @param  array<string, mixed>  $attributs */
    private function connecte(array $attributs = []): User
    {
        $user = User::factory()->create($attributs + [
            'password' => Hash::make('bon-mot-de-passe'), 'password_set_at' => now(), 'preferred_language' => 'fr',
        ]);
        Sanctum::actingAs($user);

        return $user;
    }

    /** Né de Google : ni mot de passe connu, ni numéro. @param  array<string, mixed>  $attributs */
    private function neDeGoogle(array $attributs = []): User
    {
        return $this->connecte($attributs + ['google_id' => 'g-1', 'password_set_at' => null, 'phone' => null, 'phone_verified_at' => null]);
    }

    /** Le `state` d'un départ de liaison, lu dans l'adresse du fournisseur. */
    private function depart(string $fournisseur): string
    {
        $url = $this->postJson(self::URL."/{$fournisseur}/redirect", self::MOT_DE_PASSE)->assertOk()->json('data.redirect_url');
        parse_str((string) parse_url((string) $url, PHP_URL_QUERY), $requete);

        return (string) $requete['state'];
    }

    private function profilRendu(string $id): void
    {
        $this->doublerLeReseau('google', [
            new Response(200, [], '{"access_token":"jeton","expires_in":3600}'),
            new Response(200, [], (string) json_encode($this->profilGoogle($id, 'autre@example.com'))),
        ]);
    }

    public function test_l_etat_dit_ce_qui_est_lie_et_la_preuve_a_donner(): void
    {
        $this->connecte(['google_id' => 'g-1']);

        $this->getJson(self::URL)->assertOk()->assertExactJson(['data' => [
            'accounts' => [
                ['provider' => 'google', 'configured' => true, 'linked' => true, 'removable' => true],
                ['provider' => 'facebook', 'configured' => true, 'linked' => false, 'removable' => false],
            ],
            'proof' => 'password',
            'two_factor_required' => false,
        ]]);

        $this->neDeGoogle(['google_id' => 'g-2']);
        $this->getJson(self::URL)->assertJsonPath('data.proof', 'code')->assertJsonPath('data.accounts.0.removable', false);

        $this->neDeGoogle(['google_id' => 'g-3', 'email' => null, 'email_verified_at' => null]);
        $this->getJson(self::URL)->assertJsonPath('data.proof', null);
    }

    public function test_lier_puis_entrer_par_ce_compte(): void
    {
        $user = $this->connecte(['email' => 'awa@example.com']);
        $state = $this->depart('google');
        $this->profilRendu('g-neuf');

        $this->postJson(self::URL.'/google', ['code' => 'abc', 'state' => $state])->assertOk();

        $user->refresh();
        $this->assertSame('g-neuf', $user->google_id);
        // L'adresse du compte social ne remplace rien (ADR-0033).
        $this->assertSame('awa@example.com', $user->email);
        $trace = Activity::query()->where('event', 'social_linked')->sole();
        $this->assertSame(['google'], $trace->properties['providers']);

        $this->app['auth']->forgetGuards();
        $this->retourAvecProfil('google', $this->profilGoogle('g-neuf', 'autre@example.com'))
            ->assertOk()
            ->assertJsonPath('data.user.id', $user->id);
        $this->assertSame(1, User::query()->count());
    }

    /** @return iterable<string, array{array<string, string>}> */
    public static function preuvesFausses(): iterable
    {
        yield 'sans preuve' => [[]];
        yield 'mauvais mot de passe' => [['current_password' => 'faux']];
        yield 'un code, sur un compte à mot de passe' => [['code' => '123456']];
    }

    /** @param  array<string, string>  $preuve */
    #[DataProvider('preuvesFausses')]
    public function test_sans_preuve_ni_lien_ni_detachement(array $preuve): void
    {
        $user = $this->connecte(['google_id' => 'g-1']);

        $this->postJson(self::URL.'/facebook/redirect', $preuve)->assertStatus(403)->assertJsonPath('code', 'linked_accounts.proof_invalid');
        $this->deleteJson(self::URL.'/google', $preuve)->assertStatus(403)->assertJsonPath('code', 'linked_accounts.proof_invalid');

        $this->assertSame('g-1', $user->refresh()->google_id);
    }

    public function test_detacher_sous_preuve_ferme_cette_entree(): void
    {
        $user = $this->connecte(['email' => 'awa@example.com', 'google_id' => 'g-1']);

        $this->deleteJson(self::URL.'/google', self::MOT_DE_PASSE)->assertNoContent();

        $this->assertNull($user->refresh()->google_id);
        $this->app['auth']->forgetGuards();
        $this->retourAvecProfil('google', $this->profilGoogle('g-1', 'awa@example.com'))->assertStatus(409);
    }

    public function test_la_double_authentification_se_demande_en_plus(): void
    {
        $secret = app(Google2FA::class)->generateSecretKey();
        $user = $this->connecte(['google_id' => 'g-1', 'two_factor_enabled' => true, 'two_factor_secret' => $secret]);

        $this->deleteJson(self::URL.'/google', self::MOT_DE_PASSE)->assertStatus(403)->assertJsonPath('code', 'linked_accounts.two_factor_invalid');
        $this->assertSame('g-1', $user->refresh()->google_id);

        $this->deleteJson(self::URL.'/google', self::MOT_DE_PASSE + ['two_factor_code' => app(Google2FA::class)->getCurrentOtp($secret)])->assertNoContent();
        $this->assertNull($user->refresh()->google_id);
    }

    public function test_la_derniere_voie_d_entree_ne_se_detache_pas(): void
    {
        Notification::fake();
        $user = $this->neDeGoogle();
        $preuve = ['code' => $this->codeRecu($user)];

        $this->deleteJson(self::URL.'/google', $preuve)->assertStatus(409)->assertJsonPath('code', 'linked_accounts.last_way_in');
        $this->assertSame('g-1', $user->refresh()->google_id);

        // Le code n'est pas brûlé par ce refus, et ne sert qu'une fois.
        $user->forceFill(['facebook_id' => 'fb-1'])->save();
        $this->deleteJson(self::URL.'/google', $preuve)->assertNoContent();
        $this->deleteJson(self::URL.'/facebook', $preuve)->assertStatus(403);
    }

    /** @return iterable<string, array{array<string, mixed>, array<string, mixed>, bool}> */
    public static function autresVoies(): iterable
    {
        $numero = ['phone' => '+221770009801', 'phone_verified_at' => '2026-01-01 00:00:00'];
        yield 'numéro vérifié' => [$numero, [], true];
        yield 'numéro vérifié, connexion par téléphone éteinte' => [$numero, ['auth.phone_login.enabled' => false], false];
        yield 'numéro non vérifié' => [['phone_verified_at' => null] + $numero, [], false];
        yield 'Facebook lié' => [['facebook_id' => 'fb-1'], [], true];
        yield 'Facebook lié, plus configuré' => [['facebook_id' => 'fb-1'], ['services.facebook.client_id' => null], false];
        yield 'mot de passe et adresse' => [['password_set_at' => '2026-01-01 00:00:00'], [], true];
        yield 'mot de passe sans adresse' => [['password_set_at' => '2026-01-01 00:00:00', 'email' => null, 'email_verified_at' => null], [], false];
    }

    /**
     * @param  array<string, mixed>  $attributs
     * @param  array<string, mixed>  $reglages
     */
    #[DataProvider('autresVoies')]
    public function test_ce_qui_compte_comme_une_autre_voie(array $attributs, array $reglages, bool $detachable): void
    {
        config($reglages);
        $this->neDeGoogle($attributs);

        $this->getJson(self::URL)->assertJsonPath('data.accounts.0.removable', $detachable);
    }

    public function test_un_compte_social_deja_pris_ne_se_lie_pas(): void
    {
        $autre = User::factory()->create(['google_id' => 'g-pris']);
        $user = $this->connecte();
        $state = $this->depart('google');
        $this->profilRendu('g-pris');

        $this->postJson(self::URL.'/google', ['code' => 'abc', 'state' => $state])->assertStatus(409)->assertJsonPath('code', 'linked_accounts.taken');

        $this->assertNull($user->refresh()->google_id);
        $this->assertSame('g-pris', $autre->refresh()->google_id);
    }

    public function test_un_compte_deja_lie_ne_se_remplace_pas(): void
    {
        $user = $this->connecte();
        $state = $this->depart('google');
        $user->forceFill(['google_id' => 'g-1'])->save();
        $this->profilRendu('g-2');

        $this->postJson(self::URL.'/google', ['code' => 'abc', 'state' => $state])->assertStatus(409)->assertJsonPath('code', 'linked_accounts.already_linked');
        $this->postJson(self::URL.'/google/redirect', self::MOT_DE_PASSE)->assertStatus(409);

        $this->assertSame('g-1', $user->refresh()->google_id);
    }

    public function test_un_state_ne_sert_qu_a_son_compte_et_a_son_geste(): void
    {
        // Le réseau est doublé et prêt à répondre : un refus vient du `state`, pas de l'échange.
        $this->doublerLeReseau('facebook', []);
        $this->profilRendu('g-neuf');
        $this->connecte();
        $state = $this->depart('google');

        // Un `state` de liaison n'ouvre pas de session, et n'est pas consommé par l'essai.
        $this->getJson("/api/auth/oauth/google/callback?code=abc&state={$state}")->assertStatus(422);
        // Ni ne lie Facebook…
        $this->postJson(self::URL.'/facebook', ['code' => 'abc', 'state' => $state])->assertStatus(422)->assertJsonPath('code', 'auth.oauth_state_invalid');

        // …ni un autre compte.
        $state = $this->depart('google');
        $autre = $this->connecte();
        $this->postJson(self::URL.'/google', ['code' => 'abc', 'state' => $state])->assertStatus(422)->assertJsonPath('code', 'auth.oauth_state_invalid');

        // Un `state` de connexion ne lie pas.
        Cache::put('oauth_state:connexion', ['provider' => 'google'], now()->addMinutes(5));
        $this->postJson(self::URL.'/google', ['code' => 'abc', 'state' => 'connexion'])->assertStatus(422);
        $this->assertNull($autre->refresh()->google_id);
        $this->assertSame([], $this->appelsAuFournisseur);
    }

    public function test_le_code_part_au_numero_verifie_faute_d_adresse_verifiee(): void
    {
        $sms = FakeSmsRouter::install();
        $this->neDeGoogle(['email_verified_at' => null, 'phone' => '+221770009802', 'phone_verified_at' => now()]);

        $this->postJson(self::URL.'/code')->assertStatus(202);

        $this->deleteJson(self::URL.'/google', ['code' => $sms->lastCodeFor('+221770009802')])->assertNoContent();
    }

    public function test_le_code_ne_part_ni_sans_canal_ni_pour_un_compte_a_mot_de_passe(): void
    {
        Notification::fake();
        $this->connecte();
        $this->postJson(self::URL.'/code')->assertStatus(422)->assertJsonPath('code', 'linked_accounts.password_expected');

        $this->neDeGoogle(['email' => null, 'email_verified_at' => null]);
        $this->postJson(self::URL.'/code')->assertStatus(422)->assertJsonPath('code', 'linked_accounts.no_channel');
        Notification::assertNothingSent();
    }

    public function test_sans_session_ni_fournisseur_connu_rien_n_est_servi(): void
    {
        $this->getJson(self::URL)->assertUnauthorized();
        $this->deleteJson(self::URL.'/google')->assertUnauthorized();

        $this->connecte();
        $this->deleteJson(self::URL.'/apple', self::MOT_DE_PASSE)->assertNotFound();

        config(['services.google.client_id' => null]);
        $this->postJson(self::URL.'/google/redirect', self::MOT_DE_PASSE)->assertStatus(422)->assertJsonPath('code', 'auth.oauth_not_configured');
    }

    private function codeRecu(User $user): string
    {
        $this->postJson(self::URL.'/code')->assertStatus(202);
        $code = null;
        Notification::assertSentTo($user, LinkedAccountCodeNotification::class, function (LinkedAccountCodeNotification $n) use (&$code): bool {
            $code = $n->code;

            return true;
        });

        return (string) $code;
    }
}
