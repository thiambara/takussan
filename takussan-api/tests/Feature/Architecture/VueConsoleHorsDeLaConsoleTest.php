<?php

namespace Tests\Feature\Architecture;

use App\Models\User;
use Illuminate\Routing\Route as RouteDuCadre;
use Illuminate\Support\Facades\Route;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;
use SplFileInfo;
use Tests\TestCase;

/**
 * P254.05 (TCK-3136, ADR-0144) — {@see User::agitEnConsole()} n'est vrai que sous `/api/admin`. Dans un
 * contrôleur dont aucune route n'y est, la branche n'est jamais prise, et se lit pourtant comme un
 * pouvoir du super-admin sur les routes d'agence.
 *
 * C'est la ROUTE qui juge, pas le dossier : `Api\Admin\BookingController` et
 * `Api\Admin\PropertyModerationController` ne servent que des routes d'agence.
 */
class VueConsoleHorsDeLaConsoleTest extends TestCase
{
    public function test_un_controleur_sans_route_de_console_ne_juge_pas_la_vue_plateforme(): void
    {
        $deLaConsole = $this->controleursDeLaConsole();
        $racine = app_path('Http/Controllers');
        $fautifs = [];
        $legitimes = [];

        /** @var SplFileInfo $fichier */
        foreach (new RecursiveIteratorIterator(new RecursiveDirectoryIterator($racine)) as $fichier) {
            if (! $fichier->isFile() || $fichier->getExtension() !== 'php'
                || ! $this->appelle((string) file_get_contents($fichier->getPathname()))) {
                continue;
            }
            $relatif = substr($fichier->getPathname(), strlen($racine) + 1, -4);
            $classe = 'App\\Http\\Controllers\\'.str_replace('/', '\\', $relatif);
            if (isset($deLaConsole[$classe])) {
                $legitimes[] = $classe;
            } else {
                $fautifs[] = $classe;
            }
        }
        sort($fautifs);

        $this->assertSame([], $fautifs, 'Aucune route de ces contrôleurs n\'est sous `/api/admin` : '
            .'`agitEnConsole()` y est toujours faux (ADR-0144). Retirer la branche.');
        // Non-vacuité : sans contrôleur de console reconnu, la liste ci-dessus ne prouverait rien.
        $this->assertNotEmpty($legitimes, 'Aucun contrôleur de console trouvé : la lecture des routes ou du code ne voit plus rien.');
    }

    /** @return array<string, true> */
    private function controleursDeLaConsole(): array
    {
        $classes = [];
        /** @var RouteDuCadre $route */
        foreach (Route::getRoutes() as $route) {
            if ($route->uri() === 'api/admin' || str_starts_with($route->uri(), 'api/admin/')) {
                $classes[ltrim(explode('@', $route->getActionName())[0], '\\')] = true;
            }
        }

        return $classes;
    }

    /** L'appel, pas la mention : un commentaire qui cite `agitEnConsole()` ne compte pas. */
    private function appelle(string $source): bool
    {
        foreach (token_get_all($source) as $jeton) {
            if (is_array($jeton) && $jeton[0] === T_STRING && $jeton[1] === 'agitEnConsole') {
                return true;
            }
        }

        return false;
    }
}
