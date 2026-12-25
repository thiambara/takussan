<?php

namespace Tests\Feature\Auth\Phone;

use App\Models\Enums\UserStatus;
use App\Models\User;
use App\Services\Auth\PhoneLoginService;
use App\Services\Auth\PhoneVerificationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\PersonalAccessToken;
use PragmaRX\Google2FA\Google2FA;
use Tests\Support\FakeSmsRouter;
use Tests\TestCase;

/**
 * TCK-589 AC2 — l'entrée par téléphone (ADR-0033), drapeau allumé : un numéro
 * inconnu + code valide crée UN compte, le même numéro reconnecte CE compte, la 2FA
 * reste exigée, et un numéro seulement saisi (non vérifié) ne connecte rien.
 *
 * Rouge sur `5f872f1f` : les routes n'existaient pas (404).
 */
class PhoneLoginTest extends TestCase
{
    use RefreshDatabase;

    private const NUMERO = '+221770000101';

    private FakeSmsRouter $sms;

    protected function setUp(): void
    {
        parent::setUp();
        config(['auth.phone_login.enabled' => true]);
        $this->withoutMiddleware(ThrottleRequests::class);
        $this->sms = FakeSmsRouter::install();
    }

    public function test_un_numero_inconnu_cree_un_compte_puis_le_reconnecte(): void
    {
        $premiere = $this->entrer(self::NUMERO)->assertOk()->assertJsonPath('is_new_account', true);

        $user = User::query()->where('phone', self::NUMERO)->sole();
        $this->assertNotNull($user->phone_verified_at);
        $this->assertNull($user->email);
        $this->assertNull($user->password_set_at);
        $this->assertNotEmpty($premiere->json('expires_at'));

        $this->app['auth']->forgetGuards();
        $this->withToken($premiere->json('token'))->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('phone', self::NUMERO);

        $this->travel(61)->seconds();
        $this->app['auth']->forgetGuards();
        $this->entrer(self::NUMERO)
            ->assertOk()
            ->assertJsonPath('is_new_account', false)
            ->assertJsonPath('user.id', $user->id);
        $this->assertSame(1, User::query()->where('phone', self::NUMERO)->count());
    }

    public function test_un_compte_a_2fa_recoit_le_defi_puis_entre_avec_le_totp(): void
    {
        $user = User::factory()->create([
            'phone' => self::NUMERO,
            'phone_verified_at' => now(),
            'two_factor_enabled' => true,
            'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET,
        ]);

        $this->postJson('/api/auth/phone/request-code', ['phone' => self::NUMERO])->assertStatus(202);
        $code = $this->sms->lastCodeFor(self::NUMERO);

        $this->postJson('/api/auth/phone/verify-code', ['phone' => self::NUMERO, 'code' => $code])
            ->assertOk()
            ->assertJsonPath('requires_2fa', true)
            ->assertJsonMissingPath('token');

        // Le MÊME code, reposé avec le TOTP.
        $this->postJson('/api/auth/phone/verify-code', [
            'phone' => self::NUMERO,
            'code' => $code,
            'two_factor_code' => (new Google2FA)->getCurrentOtp(self::TEST_TWO_FACTOR_SECRET),
        ])->assertOk()->assertJsonPath('user.id', $user->id)->assertJsonPath('is_new_account', false);

        // Et le code est désormais consommé.
        $this->postJson('/api/auth/phone/verify-code', ['phone' => self::NUMERO, 'code' => $code])
            ->assertStatus(422)
            ->assertJsonPath('code', 'phone_code_invalid');
    }

    public function test_un_totp_faux_ne_connecte_pas(): void
    {
        User::factory()->create([
            'phone' => self::NUMERO,
            'phone_verified_at' => now(),
            'two_factor_enabled' => true,
            'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET,
        ]);
        $this->postJson('/api/auth/phone/request-code', ['phone' => self::NUMERO]);

        $this->postJson('/api/auth/phone/verify-code', [
            'phone' => self::NUMERO,
            'code' => $this->sms->lastCodeFor(self::NUMERO),
            'two_factor_code' => '000000',
        ])->assertUnauthorized()->assertJsonPath('requires_2fa', true)->assertJsonMissingPath('token');
    }

    /** TCK-3630 (P308.01, ADR-0033, amendement du 2026-12-25) — un second facteur faux ne brûle plus le code SMS. */
    public function test_un_totp_faux_puis_juste_ouvre_la_session_avec_le_meme_code(): void
    {
        $code = $this->codeDUnCompteADeuxFacteurs();

        $this->verifier($code, ['two_factor_code' => '000000'])->assertUnauthorized()->assertJsonPath('requires_2fa', true);
        $this->verifier($code, ['recovery_code' => 'FAUXX-FAUXX'])->assertUnauthorized();

        $this->verifier($code, ['two_factor_code' => $this->totp()])->assertOk()->assertJsonStructure(['token']);
        // La session ouverte, le code a servi : usage unique.
        $this->verifier($code)->assertStatus(422)->assertJsonPath('code', 'phone_code_invalid');
    }

    /** TCK-3630 — un second facteur faux compte un essai sur le code : au cinquième, il est mort. */
    public function test_cinq_seconds_facteurs_faux_tuent_le_code(): void
    {
        $code = $this->codeDUnCompteADeuxFacteurs();

        for ($i = 0; $i < PhoneVerificationService::MAX_ATTEMPTS_PER_CODE; $i++) {
            $this->verifier($code, ['two_factor_code' => '000000'])->assertUnauthorized();
        }

        $this->verifier($code, ['two_factor_code' => $this->totp()])
            ->assertStatus(422)
            ->assertJsonPath('code', 'phone_code_invalid');
    }

    /** TCK-3630 — l'usage unique tient pendant le geste : une seconde demande, partie avant la fin de la première, échoue. */
    public function test_deux_demandes_simultanees_avec_le_meme_code_n_ouvrent_qu_une_session(): void
    {
        $this->postJson('/api/auth/phone/request-code', ['phone' => self::NUMERO])->assertStatus(202);
        $code = $this->sms->lastCodeFor(self::NUMERO);
        $seconde = null;
        $partie = false;
        User::created(function () use ($code, &$seconde, &$partie): void {
            if (! $partie) {
                $partie = true;
                $seconde = app(PhoneLoginService::class)->verify(self::NUMERO, $code, [], 'fr');
            }
        });

        $this->verifier($code)->assertOk();

        $this->assertNotNull($seconde);
        $this->assertSame(422, $seconde->getStatusCode());
        $this->assertSame(1, User::query()->where('phone', self::NUMERO)->count());
        $this->assertSame(1, PersonalAccessToken::query()->count());
    }

    /** TCK-3630 — un refus tardif rend le code : il n'a ouvert aucune session. */
    public function test_un_compte_bloque_ne_consomme_pas_le_code(): void
    {
        $user = User::factory()->create(['phone' => self::NUMERO, 'phone_verified_at' => now(), 'status' => UserStatus::Blocked]);
        $this->postJson('/api/auth/phone/request-code', ['phone' => self::NUMERO]);
        $code = $this->sms->lastCodeFor(self::NUMERO);

        $this->verifier($code)->assertForbidden()->assertJsonPath('code', 'account_blocked');
        $user->forceFill(['status' => UserStatus::Active])->save();

        $this->verifier($code)->assertOk();
    }

    public function test_un_numero_non_verifie_ne_connecte_pas_le_compte_qui_le_porte(): void
    {
        $ancien = User::factory()->create(['phone' => self::NUMERO, 'phone_verified_at' => null]);

        $reponse = $this->entrer(self::NUMERO)->assertOk()->assertJsonPath('is_new_account', true);

        $this->assertNotSame($ancien->id, $reponse->json('user.id'));
        $this->assertNull($ancien->fresh()->phone_verified_at);
    }

    public function test_un_code_faux_rend_422(): void
    {
        $this->postJson('/api/auth/phone/request-code', ['phone' => self::NUMERO]);

        $this->postJson('/api/auth/phone/verify-code', ['phone' => self::NUMERO, 'code' => '999999'])
            ->assertStatus(422)
            ->assertJsonPath('code', 'phone_code_invalid');
        $this->assertSame(0, User::query()->where('phone', self::NUMERO)->count());
    }

    public function test_un_numero_injoignable_est_refuse(): void
    {
        $this->postJson('/api/auth/phone/request-code', ['phone' => '+330612345678'])->assertStatus(422);
        $this->assertSame([], $this->sms->sent);
    }

    /**
     * TCK-633 (lot C, tour 3) — l'entrée par téléphone ouvre une session : son `user` est posé tel
     * quel par le front (`openSession`), il doit donc porter les clés « pour soi » comme
     * `/api/auth/me`. Elles manquaient (`$request->user()` est nul à l'entrée) : la question
     * WhatsApp n'était pas posée, et la phrase des CGU était proposée à tort.
     */
    public function test_la_reponse_porte_les_cles_pour_soi_comme_me(): void
    {
        $user = User::factory()->create(['phone' => self::NUMERO, 'phone_verified_at' => now(), 'phone_whatsapp' => true]);
        $user->forceFill(['terms_accepted_at' => now(), 'terms_version' => '2026-10'])->save();

        $reponse = $this->entrer(self::NUMERO)->assertOk()->assertJsonPath('user.id', $user->id);
        $servi = $reponse->json('user');
        foreach (['phone_whatsapp', 'secondary_phone', 'secondary_phone_verified_at', 'secondary_phone_whatsapp', 'terms_accepted_at'] as $cle) {
            $this->assertArrayHasKey($cle, $servi, $cle);
        }
        $this->assertTrue($servi['phone_whatsapp']);
        $this->assertNotNull($servi['terms_accepted_at']);

        $this->app['auth']->forgetGuards();
        $me = $this->withToken($reponse->json('token'))->getJson('/api/auth/me')->assertOk()->json();
        $this->assertEqualsCanonicalizing(array_keys($me), array_keys($servi));
    }

    private function codeDUnCompteADeuxFacteurs(): string
    {
        User::factory()->create([
            'phone' => self::NUMERO,
            'phone_verified_at' => now(),
            'two_factor_enabled' => true,
            'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET,
        ]);
        $this->postJson('/api/auth/phone/request-code', ['phone' => self::NUMERO])->assertStatus(202);

        return $this->sms->lastCodeFor(self::NUMERO);
    }

    private function totp(): string
    {
        return app(Google2FA::class)->getCurrentOtp(self::TEST_TWO_FACTOR_SECRET);
    }

    /** @param  array<string, string>  $preuve */
    private function verifier(string $code, array $preuve = []): TestResponse
    {
        return $this->postJson('/api/auth/phone/verify-code', ['phone' => self::NUMERO, 'code' => $code] + $preuve);
    }

    private function entrer(string $numero): TestResponse
    {
        $this->postJson('/api/auth/phone/request-code', ['phone' => $numero])->assertStatus(202);

        return $this->postJson('/api/auth/phone/verify-code', [
            'phone' => $numero,
            'code' => $this->sms->lastCodeFor($numero),
        ]);
    }
}
