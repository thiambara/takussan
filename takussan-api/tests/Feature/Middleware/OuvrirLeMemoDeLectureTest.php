<?php

namespace Tests\Feature\Middleware;

use App\Http\Middleware\OuvrirLeMemoDeLecture;
use App\Models\Agency;
use App\Models\User;
use App\Support\MemoDeLecture;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Request;
use Illuminate\Http\Response;
use RuntimeException;
use Tests\TestCase;

/** TCK-4104 (ADR-0177) — le mémo ne vit que le temps d'une lecture HTTP. */
class OuvrirLeMemoDeLectureTest extends TestCase
{
    use RefreshDatabase;

    private function lire(string $methode): int
    {
        $lectures = 0;
        (new OuvrirLeMemoDeLecture)->handle(Request::create('/', $methode), function () use (&$lectures): Response {
            foreach ([1, 2, 3] as $_) {
                MemoDeLecture::retenir('cle', function () use (&$lectures): ?string {
                    $lectures++;

                    return null;
                });
            }

            return new Response;
        });

        return $lectures;
    }

    public function test_une_lecture_ne_demande_qu_une_fois_meme_une_reponse_nulle(): void
    {
        $this->assertSame(1, $this->lire('GET'));
        $this->assertSame(1, $this->lire('GET'), 'La requête suivante relit.');
    }

    public function test_une_ecriture_relit_toujours(): void
    {
        foreach (['POST', 'PUT', 'PATCH', 'DELETE'] as $methode) {
            $this->assertSame(3, $this->lire($methode), $methode);
        }
    }

    public function test_une_exception_ferme_le_memo(): void
    {
        try {
            (new OuvrirLeMemoDeLecture)->handle(Request::create('/'), fn () => throw new RuntimeException);
        } catch (RuntimeException) {
        }

        $this->assertFalse(MemoDeLecture::ouvert());
    }

    public function test_un_profil_retire_ne_compte_plus_a_la_requete_suivante(): void
    {
        $agence = Agency::factory()->create();
        $agent = User::factory()->create();
        $this->materializeRoleProfile($agent, 'agent', $agence);
        $route = "/api/me/capabilities?agency_id={$agence->id}";

        $avant = $this->actingAs($agent, 'sanctum')->getJson($route)->assertOk()->json();
        $agent->agentProfiles()->update(['status' => 'suspended']);

        $apres = $this->actingAs($agent->fresh(), 'sanctum')->getJson($route);
        $this->assertNotEquals($avant, $apres->json());
    }
}
