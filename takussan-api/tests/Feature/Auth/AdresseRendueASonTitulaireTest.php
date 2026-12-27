<?php

namespace Tests\Feature\Auth;

use App\Models\AppNotification;
use App\Models\Enums\UserStatus;
use App\Models\User;
use Illuminate\Database\Events\TransactionRolledBack;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\FakeSmsRouter;
use Tests\Support\RetourDuFournisseur;
use Tests\TestCase;

/** P296.07 (TCK-3594, ADR-0033) — une adresse jamais vérifiée ne ferme pas Google à son vrai titulaire. */
class AdresseRendueASonTitulaireTest extends TestCase
{
    use RefreshDatabase;
    use RetourDuFournisseur;

    private const ADRESSE = 'titulaire@example.com';

    private const NUMERO = '+221770009601';

    private FakeSmsRouter $sms;

    protected function setUp(): void
    {
        parent::setUp();
        $this->sms = FakeSmsRouter::install();
        config(['auth.phone_login.enabled' => true]);
    }

    /** @param  array<string, mixed>  $attributs */
    private function porteur(array $attributs = []): User
    {
        return User::factory()->create($attributs + [
            'email' => self::ADRESSE,
            'email_verified_at' => null,
            'phone' => self::NUMERO,
            'phone_verified_at' => now(),
            'preferred_language' => 'fr',
        ]);
    }

    public function test_l_adresse_passe_au_titulaire_et_le_porteur_est_averti(): void
    {
        $porteur = $this->porteur();

        $id = $this->retourAvecProfil('google', $this->profilGoogle('g-titulaire', self::ADRESSE))
            ->assertOk()
            ->json('data.user.id');

        // Un compte à lui, jamais celui du porteur.
        $this->assertNotSame($porteur->id, $id);
        $titulaire = User::query()->findOrFail($id);
        $this->assertSame(self::ADRESSE, $titulaire->email);
        $this->assertNotNull($titulaire->email_verified_at);

        $porteur->refresh();
        $this->assertNull($porteur->email);
        $this->assertNull($porteur->google_id);
        $this->assertSame(self::NUMERO, $porteur->phone);
        $this->assertNotNull($porteur->phone_verified_at);

        $this->assertSame(
            [__('notifications.codes.account.email_released.sms', [], 'fr')],
            array_column($this->sms->sentTo(self::NUMERO), 'message'),
        );
        $this->assertSame(1, AppNotification::query()->where('user_id', $porteur->id)->where('code', 'account.email_released')->count());

        $trace = Activity::query()->where('event', 'email_released')->sole();
        $this->assertTrue($porteur->is($trace->subject));
        $this->assertStringNotContainsString(self::ADRESSE, (string) $trace->properties);
    }

    /** @return iterable<string, array{array<string, mixed>, mixed}> */
    public static function refus(): iterable
    {
        yield 'sans numéro vérifié' => [['phone_verified_at' => null], true];
        yield 'sans numéro' => [['phone' => null, 'phone_verified_at' => null], true];
        yield 'adresse vérifiée chez l\'autre' => [['email_verified_at' => '2026-01-01 00:00:00'], true];
        yield 'Google n\'atteste pas' => [[], false];
        yield 'compte bloqué' => [['status' => UserStatus::Blocked], true];
    }

    /** @param  array<string, mixed>  $attributs */
    #[DataProvider('refus')]
    public function test_sinon_409_et_rien_ne_change(array $attributs, mixed $atteste): void
    {
        $porteur = $this->porteur($attributs);
        $avant = $porteur->fresh()->getAttributes();

        $this->retourAvecProfil('google', $this->profilGoogle('g-titulaire', self::ADRESSE, $atteste))
            ->assertStatus(409)
            ->assertJsonPath('code', 'auth.oauth_email_taken');

        $this->assertSame($avant, $porteur->fresh()->getAttributes());
        $this->assertSame(1, User::query()->count());
        $this->assertSame([], $this->sms->sent);
        $this->assertSame(0, AppNotification::query()->count());
    }

    public function test_un_numero_qui_n_ouvre_pas_le_compte_ne_suffit_pas(): void
    {
        config(['auth.phone_login.enabled' => false]);
        $porteur = $this->porteur();

        $this->retourAvecProfil('google', $this->profilGoogle('g-titulaire', self::ADRESSE))->assertStatus(409);

        $this->assertSame(self::ADRESSE, $porteur->fresh()->email);
    }

    public function test_facebook_n_atteste_jamais(): void
    {
        $porteur = $this->porteur();

        $this->retourAvecProfil('facebook', ['id' => 'fb-1', 'name' => 'Awa Ndiaye', 'email' => self::ADRESSE])->assertStatus(409);

        $this->assertSame(self::ADRESSE, $porteur->fresh()->email);
    }

    public function test_le_porteur_est_lu_sous_verrou(): void
    {
        $this->porteur();
        DB::enableQueryLog();

        $this->retourAvecProfil('google', $this->profilGoogle('g-titulaire', self::ADRESSE))->assertOk();

        $verrous = array_filter(
            array_column(DB::getQueryLog(), 'query'),
            fn (string $sql): bool => str_contains($sql, 'from "users"') && str_contains($sql, 'email') && str_contains($sql, 'for update'),
        );
        $this->assertCount(1, $verrous);
    }

    public function test_deux_retours_simultanes_un_seul_compte_et_un_seul_avis(): void
    {
        $porteur = $this->porteur();
        // L'autre retour rend l'adresse et crée le compte pendant que celui-ci écrit : l'index refuse celui-ci.
        $autre = function () use ($porteur): User {
            User::query()->whereKey($porteur->id)->update(['email' => null]);

            return User::factory()->create(['google_id' => 'g-titulaire', 'email' => self::ADRESSE]);
        };
        $croise = false;
        User::creating(function () use (&$croise, $autre): void {
            if (! $croise) {
                $croise = true;
                $autre();
            }
        });
        $gagnant = null;
        Event::listen(TransactionRolledBack::class, function () use (&$gagnant, $autre): void {
            $gagnant ??= $autre()->id;
        });

        $this->retourAvecProfil('google', $this->profilGoogle('g-titulaire', self::ADRESSE))
            ->assertOk()
            ->assertJsonPath('data.user.id', $gagnant);

        $this->assertSame(1, User::query()->where('email', self::ADRESSE)->count());
        // L'avis est celui de l'autre retour ; celui-ci, annulé, n'en envoie pas un second.
        $this->assertSame([], $this->sms->sent);
        $this->assertSame(0, Activity::query()->where('event', 'email_released')->count());
    }

    public function test_un_second_retour_entre_dans_le_meme_compte(): void
    {
        $this->porteur();
        $premier = $this->retourAvecProfil('google', $this->profilGoogle('g-titulaire', self::ADRESSE))->json('data.user.id');
        $second = $this->retourAvecProfil('google', $this->profilGoogle('g-titulaire', self::ADRESSE))->json('data.user.id');

        $this->assertSame($premier, $second);
        $this->assertCount(1, $this->sms->sentTo(self::NUMERO));
    }
}
