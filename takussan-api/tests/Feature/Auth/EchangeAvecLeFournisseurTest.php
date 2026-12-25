<?php

namespace Tests\Feature\Auth;

use App\Models\User;
use GuzzleHttp\Exception\ConnectException;
use GuzzleHttp\Psr7\Request;
use GuzzleHttp\Psr7\Response;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Support\RetourDuFournisseur;
use Tests\TestCase;

/** P296.08 (TCK-3588) — l'échange avec Google ou Facebook est borné, et son échec est un code, jamais un 500. */
class EchangeAvecLeFournisseurTest extends TestCase
{
    use RefreshDatabase;
    use RetourDuFournisseur;

    #[TestWith(['google'])]
    #[TestWith(['facebook'])]
    public function test_les_deux_appels_partent_avec_leurs_delais(string $fournisseur): void
    {
        $this->retourAvecProfil($fournisseur, ['sub' => 'x-1', 'id' => 'x-1', 'name' => 'Awa Ndiaye', 'email' => 'awa@example.com'])->assertOk();

        $this->assertCount(2, $this->appelsAuFournisseur);
        foreach ($this->appelsAuFournisseur as $appel) {
            $this->assertSame(5, $appel['options']['connect_timeout'] ?? null);
            $this->assertSame(10, $appel['options']['timeout'] ?? null);
        }
    }

    #[TestWith(['google', 400])]
    #[TestWith(['google', 401])]
    #[TestWith(['facebook', 400])]
    public function test_un_refus_du_fournisseur_rend_422(string $fournisseur, int $statut): void
    {
        $this->retourAvecReponses($fournisseur, [new Response($statut, [], '{"error":"invalid_grant"}')])
            ->assertStatus(422)
            ->assertJsonPath('code', 'auth.oauth_state_invalid');

        $this->assertSame(0, User::query()->count());
    }

    #[TestWith(['google'])]
    #[TestWith(['facebook'])]
    public function test_une_panne_du_fournisseur_rend_502(string $fournisseur): void
    {
        $this->retourAvecReponses($fournisseur, [new Response(503, [], 'indisponible')])
            ->assertStatus(502)
            ->assertJsonPath('code', 'http.bad_gateway');
    }

    #[TestWith(['google'])]
    #[TestWith(['facebook'])]
    public function test_un_delai_depasse_rend_502(string $fournisseur): void
    {
        $this->retourAvecReponses($fournisseur, [new ConnectException('cURL error 28: Operation timed out', new Request('POST', 'https://exemple.test'))])
            ->assertStatus(502)
            ->assertJsonPath('code', 'http.bad_gateway');
    }

    public function test_le_refus_du_second_appel_est_traite_comme_le_premier(): void
    {
        $this->retourAvecReponses('google', [
            new Response(200, [], '{"access_token":"j"}'),
            new Response(500, [], 'panne'),
        ])->assertStatus(502)->assertJsonPath('code', 'http.bad_gateway');
    }

    public function test_une_reponse_sans_identifiant_n_ouvre_le_compte_de_personne(): void
    {
        User::factory()->create(['google_id' => null]);

        $this->retourAvecProfil('google', ['name' => 'Sans identifiant', 'email' => 'x@example.com'])
            ->assertStatus(502)
            ->assertJsonPath('code', 'http.bad_gateway');
    }
}
