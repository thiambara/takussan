<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-3365 (P277.05) — la connexion Apple est retirée tant qu'aucun compte Apple ni application iPhone n'est décidé.
 * Les clés sont posées exprès : le 404 vient de la route absente, pas d'un fournisseur non configuré (422).
 */
class ConnexionAppleRetireeTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        config(['services.apple' => [
            'client_id' => 'com.takussan.test',
            'team_id' => 'TEAM123',
            'key_id' => 'KEY123',
            'redirect' => 'http://localhost/auth/oauth/apple/callback',
        ]]);
    }

    /** @return array<string, array{0: string, 1: string}> */
    public static function adresses(): array
    {
        return [
            'départ, GET' => ['GET', 'redirect'],
            'départ, POST' => ['POST', 'redirect'],
            'retour, GET' => ['GET', 'callback'],
            'retour, POST' => ['POST', 'callback'],
        ];
    }

    #[DataProvider('adresses')]
    public function test_les_adresses_d_apple_rendent_404(string $methode, string $etape): void
    {
        Cache::put('oauth_state:valid', ['provider' => 'apple'], now()->addMinutes(5));

        $this->json($methode, "/api/auth/oauth/apple/{$etape}", ['code' => 'abc', 'state' => 'valid'])->assertNotFound();
    }

    public function test_apple_n_est_plus_dans_la_liste_des_fournisseurs(): void
    {
        $reponse = $this->getJson('/api/auth/oauth/providers')->assertOk();

        $this->assertSame(['google', 'facebook'], array_column($reponse->json('data.providers'), 'provider'));
    }

    public function test_un_compte_rattache_a_apple_se_connecte_par_son_mot_de_passe(): void
    {
        $compte = User::factory()->create(['apple_id' => 'apple-sub-1', 'password' => bcrypt('password123')]);

        $this->postJson('/api/auth/login', ['email' => $compte->email, 'password' => 'password123'])
            ->assertOk()
            ->assertJsonPath('user.id', $compte->id)
            ->assertJsonStructure(['token']);

        $this->assertSame('apple-sub-1', $compte->fresh()->apple_id);
    }
}
