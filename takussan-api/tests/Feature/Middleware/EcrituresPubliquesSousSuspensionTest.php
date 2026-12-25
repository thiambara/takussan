<?php

namespace Tests\Feature\Middleware;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Route;
use Illuminate\Support\Facades\Route as Routes;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\Support\SuspensionDAgence;
use Tests\TestCase;

/**
 * TCK-3607 (P295.01 ; ADR-0048, amendement du 2026-12-25) — le pendant public de `ecritures-rangees.txt` : ce que chaque
 * écriture sans session fait d'une agence suspendue est nommé. Les refus (`refusee`) sont éprouvés là où ils vivent.
 */
class EcrituresPubliquesSousSuspensionTest extends TestCase
{
    use FabriqueDemandesEtVisites, RefreshDatabase, SuspensionDAgence;

    private const REGISTRE = __DIR__.'/../../fixtures/ecritures-publiques-rangees.txt';

    public function test_chaque_ecriture_publique_est_rangee_avec_sa_raison(): void
    {
        $routes = [];
        foreach (Routes::getRoutes() as $route) {
            /** @var Route $route */
            if (! str_starts_with($route->uri(), 'api/') || in_array('auth:sanctum', $route->gatherMiddleware(), true)) {
                continue;
            }
            foreach (array_diff($route->methods(), ['GET', 'HEAD', 'OPTIONS']) as $methode) {
                $routes[] = "{$methode} ".$route->uri();
            }
        }
        $rangees = $this->rangees();
        sort($routes);
        $connues = array_column($rangees, 'route');
        sort($connues);

        $this->assertSame($routes, $connues, 'tests/fixtures/ecritures-publiques-rangees.txt ne recense pas exactement les écritures publiques.');
        foreach ($rangees as $r) {
            $this->assertContains($r['rang'], ['sans-agence', 'refusee', 'hors-ligne', 'ouverte'], $r['route']);
            $this->assertNotSame('', $r['raison'], $r['route']);
        }
    }

    public function test_une_ecriture_hors_ligne_rend_404_quand_l_agence_est_suspendue(): void
    {
        $agence = $this->agence();
        $bien = $this->bienDe($agence);
        $agent = $this->personnel($agence);
        $agent->forceFill(['username' => 'fiche-publique'])->save();
        $corps = [
            'name' => 'Awa Ndiaye', 'phone' => '+221771234567', 'email' => 'awa@example.test', 'message' => 'Bonjour, ce bien est-il libre ?',
            'scheduled_at' => $this->creneau(), 'reason' => 'fraud', 'channel' => 'phone',
        ];
        $adresses = array_map(
            fn (array $r) => '/'.str_replace(['agents/{slug}', '{slug}'], ['agents/fiche-publique', $bien->slug], explode(' ', $r['route'])[1]),
            array_filter($this->rangees(), fn (array $r) => $r['rang'] === 'hors-ligne'),
        );
        $this->assertNotEmpty($adresses);
        foreach ($adresses as $adresse) {
            $this->assertNotSame(404, $this->postJson($adresse, $corps)->status(), "témoin, agence active : {$adresse}");
        }

        $this->suspendreParLaConsole($agence);
        $this->app['auth']->forgetGuards();

        foreach ($adresses as $adresse) {
            $this->postJson($adresse, $corps)->assertStatus(str_ends_with($adresse, '/view') ? 204 : 404);
        }
    }

    /** @return list<array{rang: string, route: string, raison: string}> */
    private function rangees(): array
    {
        $lignes = array_filter(array_map('trim', file(self::REGISTRE)), fn (string $l) => $l !== '' && $l[0] !== '#');

        return array_values(array_map(function (string $ligne): array {
            [$tete, $raison] = array_pad(explode(' — ', $ligne, 2), 2, '');
            [$rang, $route] = explode(' ', $tete, 2);

            return ['rang' => $rang, 'route' => $route, 'raison' => trim($raison)];
        }, $lignes));
    }
}
