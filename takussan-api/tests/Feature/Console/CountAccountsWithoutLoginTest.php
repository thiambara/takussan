<?php

namespace Tests\Feature\Console;

use App\Models\Enums\InvitationStatus;
use App\Models\Invitation;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/** TCK-3859 (P329.02) — la commande compte les comptes sans voie d'entrée, sans rien écrire ni rien nommer. */
class CountAccountsWithoutLoginTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['auth.phone_login.enabled' => true, 'sms.otp_allowed_country_codes' => ['221']]);
    }

    public function test_seuls_les_comptes_sans_aucune_voie_sont_comptes(): void
    {
        $invite = $this->compte('+33612345678');
        Invitation::factory()->create(['invited_user_id' => $invite->id, 'status' => InvitationStatus::Accepted]);
        $this->compte('+33612345679');
        $this->compte('+221770009271', verifie: false);
        // Une voie chacun : le code, l'adresse, le fournisseur social. Et un compte supprimé.
        $this->compte('+221770009272');
        $this->compte('+33612345680', ['email' => 'awa@example.com']);
        $this->compte('+33612345681', ['google_id' => 'g-1']);
        $this->compte('+33612345682')->delete();

        $ecritures = [];
        DB::listen(function ($requete) use (&$ecritures): void {
            if (! str_starts_with(strtolower(ltrim($requete->sql)), 'select')) {
                $ecritures[] = $requete->sql;
            }
        });

        $this->artisan('account:count-without-login')
            ->expectsOutput('account:count-without-login — sans_voie=3 dont_invitation_acceptee=1')
            ->doesntExpectOutputToContain('+33')
            ->assertSuccessful();
        $this->assertSame([], $ecritures);
    }

    public function test_la_connexion_par_numero_eteinte_ne_laisse_aucune_voie_a_un_numero(): void
    {
        config(['auth.phone_login.enabled' => false]);
        $this->compte('+221770009272');

        $this->artisan('account:count-without-login')
            ->expectsOutput('account:count-without-login — sans_voie=1 dont_invitation_acceptee=0')->assertSuccessful();
    }

    /** @param  array<string, mixed>  $champs */
    private function compte(string $numero, array $champs = [], bool $verifie = true): User
    {
        return User::factory()->create([
            'email' => null, 'phone' => $numero, 'phone_verified_at' => $verifie ? now() : null, ...$champs,
        ]);
    }
}
