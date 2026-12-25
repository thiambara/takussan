<?php

namespace Tests\Feature\Auth\Phone;

use App\Models\AppNotification;
use App\Models\User;
use App\Services\Auth\PhoneSendQuota;
use App\Services\Auth\PhoneVerificationService;
use Closure;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Hash;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FakeSmsRouter;
use Tests\TestCase;

/**
 * P213.02 (TCK-2197) — `POST /api/auth/phone/send-otp` avec un numéro neuf juge le délai de renvoi
 * du compte et le quota du numéro entrant AVANT d'écrire : un 429 n'écrit rien et n'annonce rien.
 * TCK-3640 (P308.06) — l'avis du remplacement d'un numéro vérifié part dès l'écriture, une fois, même
 * si le SMS au nouveau numéro échoue ; un refus jugé avant l'écriture ne consomme pas la preuve.
 */
class PhoneResendAvantEcritureTest extends TestCase
{
    use RefreshDatabase;

    private const ANCIEN = '+221770009701';

    private const NOUVEAU = '+221770009702';

    private FakeSmsRouter $sms;

    protected function setUp(): void
    {
        parent::setUp();
        $this->withoutMiddleware(ThrottleRequests::class);
        $this->sms = FakeSmsRouter::install();
    }

    private function compte(string $numero = self::ANCIEN): User
    {
        return User::factory()->create([
            'phone' => $numero, 'phone_verified_at' => now(),
            'password' => Hash::make('bon-mot-de-passe'), 'password_set_at' => now(),
            'preferred_language' => 'fr',
        ]);
    }

    private function remplacer(User $u, string $numero = self::NOUVEAU): TestResponse
    {
        Sanctum::actingAs($u);

        return $this->postJson('/api/auth/phone/send-otp', ['phone' => $numero, 'current_password' => 'bon-mot-de-passe']);
    }

    private function assertIntact(User $u): void
    {
        $frais = $u->fresh();
        $this->assertSame(self::ANCIEN, $frais->phone);
        $this->assertNotNull($frais->phone_verified_at);
        $this->assertAucunAvis($u);
    }

    private function assertAucunAvis(User $u): void
    {
        $this->assertSame(0, AppNotification::query()->where('user_id', $u->id)->where('code', 'account.phone_changed')->count());
        $this->assertSame([], $this->sms->sentTo(self::ANCIEN));
    }

    public function test_dans_le_delai_de_renvoi_rien_n_est_ecrit_ni_annonce(): void
    {
        $u = $this->compte();
        app(PhoneVerificationService::class)->holdResendCooldown($u);

        $this->remplacer($u)->assertStatus(429)->assertJsonPath('code', 'phone.resend_too_soon');

        $this->assertIntact($u);
        $this->assertSame([], $this->sms->sentTo(self::NOUVEAU));
    }

    public function test_un_numero_entrant_a_quota_epuise_n_est_pas_ecrit(): void
    {
        $u = $this->compte();
        for ($i = 0; $i < PhoneSendQuota::PER_DAY; $i++) {
            app(PhoneSendQuota::class)->hit(self::NOUVEAU);
        }

        $this->remplacer($u)->assertStatus(429)->assertJsonPath('code', 'phone.send_limit_day');

        $this->assertIntact($u);
    }

    /** TCK-3640 — le numéro reste écrit (TCK-2197) : l'ancien titulaire l'apprend sur ce 503, et le second essai ne le redit pas. */
    #[DataProvider('envoisImpossibles')]
    public function test_un_remplacement_dont_le_sms_ne_part_pas_est_annonce_une_seule_fois(string $panne, string $refus): void
    {
        $u = $this->compte();
        $retablir = $this->{$panne}();

        $this->remplacer($u)->assertStatus(503)->assertJsonPath('code', $refus);
        $this->assertSame(self::NOUVEAU, $u->fresh()->phone);
        $this->assertUnSeulAvis($u);

        $retablir();
        $this->travel(61)->seconds(); // le délai de renvoi du compte
        $this->remplacer($u)->assertOk();
        $this->assertCount(1, $this->sms->sentTo(self::NOUVEAU));
        $this->assertUnSeulAvis($u);
    }

    /** @return array<string, array{string, string}> */
    public static function envoisImpossibles(): array
    {
        return [
            'plafond du jour atteint' => ['atteindreLePlafondDuJour', 'sms_capacity_reached'],
            'fournisseur en panne' => ['couperLeFournisseurDuNouveau', 'phone.sms_undelivered'],
        ];
    }

    private function atteindreLePlafondDuJour(): Closure
    {
        config(['sms.otp_daily_cap' => 0]);

        return fn () => config(['sms.otp_daily_cap' => 2000]);
    }

    private function couperLeFournisseurDuNouveau(): Closure
    {
        $this->sms->refused = [self::NOUVEAU];

        return fn () => $this->sms->refused = [];
    }

    private function assertUnSeulAvis(User $u): void
    {
        $this->assertCount(1, $this->sms->sentTo(self::ANCIEN));
        $this->assertSame(1, AppNotification::query()->where('user_id', $u->id)->where('code', 'account.phone_changed')->count());
    }

    public function test_un_envoi_reussi_ecrit_et_annonce_une_fois(): void
    {
        $u = $this->compte();

        $this->remplacer($u)->assertOk();

        $this->assertSame(self::NOUVEAU, $u->fresh()->phone);
        $this->assertNull($u->fresh()->phone_verified_at);
        $this->assertUnSeulAvis($u);
    }

    public function test_la_reponse_neutre_annonce_le_remplacement_comme_un_envoi_reel(): void
    {
        User::factory()->create(['phone' => self::NOUVEAU, 'phone_verified_at' => now()]);
        $u = $this->compte();

        $this->remplacer($u)->assertOk();

        $this->assertSame(self::NOUVEAU, $u->fresh()->phone);
        $this->assertSame(1, AppNotification::query()->where('user_id', $u->id)->where('code', 'account.phone_changed')->count());
    }
}
