<?php

namespace Tests\Feature\Auth;

use App\Domain\Notifications\NotificationCode;
use App\Models\AppNotification;
use App\Models\User;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Password;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\RetourDuFournisseur;
use Tests\TestCase;

/**
 * P296.06 (TCK-3602, ADR-0033) — la réinitialisation prouve la boîte ; un compte social posé avant sur une adresse
 * jamais vérifiée, lui, ne prouvait rien. Il ne garde pas l'entrée du compte repris.
 */
class ReinitialisationDetacheLesComptesSociauxTest extends TestCase
{
    use RefreshDatabase;
    use RetourDuFournisseur;

    private const ADRESSE = 'cible@example.com';

    /** @param  array<string, mixed>  $attributs */
    private function compte(array $attributs): User
    {
        return User::factory()->create($attributs + ['email' => self::ADRESSE, 'email_verified_at' => null, 'preferred_language' => 'fr']);
    }

    private function reinitialiser(User $user): void
    {
        $this->postJson('/api/auth/reset-password', [
            'token' => Password::broker()->createToken($user),
            'email' => self::ADRESSE,
            'password' => 'Motdepasse-Solide-2026',
            'password_confirmation' => 'Motdepasse-Solide-2026',
        ])->assertOk();
    }

    public function test_l_ancien_acces_facebook_n_entre_plus_dans_le_compte_repris(): void
    {
        $compte = $this->compte(['facebook_id' => 'fb-intrus', 'google_id' => 'g-intrus']);

        $this->reinitialiser($compte);

        $compte->refresh();
        $this->assertNull($compte->facebook_id);
        $this->assertNull($compte->google_id);

        // Le parcours du constat : le même profil Facebook, la même adresse → plus de session, aucun compte de plus.
        $this->retourAvecProfil('facebook', ['id' => 'fb-intrus', 'name' => 'Intrus', 'email' => self::ADRESSE])
            ->assertStatus(409)
            ->assertJsonPath('code', 'auth.oauth_email_taken');
        $this->assertSame(1, User::query()->count());
        $this->assertSame(0, $compte->tokens()->count());

        // La personne en est avertie, et le geste est journalisé sans l'identifiant.
        $this->assertSame(1, AppNotification::query()->where('user_id', $compte->id)->where('code', 'account.social_unlinked')->count());
        $trace = Activity::query()->where('event', 'social_unlinked')->sole();
        $this->assertTrue($compte->is($trace->subject));
        $this->assertSame(['google', 'facebook'], $trace->properties['providers']);
        $this->assertStringNotContainsString('intrus', (string) $trace->properties);
    }

    public function test_l_avis_part_aussi_par_e_mail(): void
    {
        Notification::fake();
        $compte = $this->compte(['google_id' => 'g-intrus']);

        $this->reinitialiser($compte);

        Notification::assertSentTo($compte, CodedNotification::class, fn (CodedNotification $n, array $canaux): bool => $n->code === NotificationCode::AccountSocialUnlinked && in_array('mail', $canaux, true));
    }

    /** @return iterable<string, array{array<string, mixed>}> */
    public static function rienADetacher(): iterable
    {
        yield 'adresse vérifiée avant' => [['google_id' => 'g-1', 'email_verified_at' => '2026-01-01 00:00:00']];
        yield 'aucun compte social' => [[]];
    }

    /** @param  array<string, mixed>  $attributs */
    #[DataProvider('rienADetacher')]
    public function test_sinon_rien_ne_change_et_personne_n_est_averti(array $attributs): void
    {
        $compte = $this->compte($attributs);

        $this->reinitialiser($compte);

        $this->assertSame($attributs['google_id'] ?? null, $compte->refresh()->google_id);
        $this->assertSame(0, AppNotification::query()->where('code', 'account.social_unlinked')->count());
        $this->assertSame(0, Activity::query()->where('event', 'social_unlinked')->count());
    }
}
