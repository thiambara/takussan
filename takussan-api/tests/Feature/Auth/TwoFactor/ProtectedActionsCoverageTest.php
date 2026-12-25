<?php

namespace Tests\Feature\Auth\TwoFactor;

use App\Http\Controllers\Api\Admin\PlatformPayoutController;
use App\Http\Controllers\Api\Admin\PropertyModerationController;
use App\Http\Controllers\Api\Admin\SuperAdminInvitationController;
use App\Http\Controllers\Api\Admin\UserLifecycleController;
use App\Http\Controllers\Api\AgentProfileController;
use App\Http\Controllers\Api\LeaseDepositRefundController;
use App\Http\Controllers\Api\LeaseEarlyTerminationController;
use App\Http\Controllers\Api\Me\PayoutMethodController as MePayoutMethodController;
use App\Http\Controllers\Api\PayoutController;
use App\Http\Controllers\Api\PayoutMethodController;
use App\Http\Controllers\Api\ReviewController;
use App\Http\Controllers\Api\ServiceProviderBillController;
use App\Http\Controllers\Api\UserAdminController;
use App\Http\Middleware\RequireTwoFactor;
use App\Support\Security\ProtectedActions;
use Illuminate\Routing\Route as RouteDefinition;
use Illuminate\Routing\Router;
use Illuminate\Support\Facades\Route;
use Tests\TestCase;

/**
 * TCK-589 AC9 — la garde du point 8 : la liste des actions protégées apparie par
 * action de contrôleur, et elle casse dans les DEUX sens.
 *
 *  1. Une route mutante d'une famille protégée absente de la liste ET des exemptions :
 *     rouge. La famille se compose par CONTRÔLEUR (vérification adverse M4) : ceux des
 *     fichiers de `FAMILIES`, plus `FAMILY_CONTROLLERS` ; leurs routes sont cherchées
 *     dans TOUTE la table. C'est ce qui attrape la route ajoutée demain à
 *     `integrations.php`, comme celle d'un contrôleur de famille posée ailleurs.
 *  2. Une entrée de liste qui ne résout aucune route enregistrée : rouge — une
 *     action renommée ne laisse pas un trou silencieux.
 *
 * Chaque fichier de famille est rejoué dans un routeur NEUF (façade échangée le
 * temps du `require`) : on sait ainsi exactement quels contrôleurs il déclare, ce que
 * la table globale des routes ne dit pas.
 */
class ProtectedActionsCoverageTest extends TestCase
{
    /**
     * Vérification adverse M4 — la garde apparie par CONTRÔLEUR, plus par fichier : les
     * contrôleurs d'une famille sont ceux des fichiers de `FAMILIES` (filtrés) et ceux de
     * `FAMILY_CONTROLLERS` ; puis TOUTE route enregistrée de l'un d'eux, quel que soit son
     * fichier, doit être listée. Rejouer les seuls fichiers déclarés laissait
     * `profiles.php` (suspendre, retirer un agent) hors de vue.
     */
    public function test_chaque_route_mutante_d_une_famille_est_listee(): void
    {
        $famille = array_fill_keys(ProtectedActions::FAMILY_CONTROLLERS, true);
        foreach (ProtectedActions::FAMILIES as $fichier => $controleurs) {
            foreach ($this->routesDeclareesPar($fichier) as $route) {
                $classe = explode('@', ProtectedActions::normalize($route->getActionName()))[0];
                if ($controleurs === null || in_array($classe, $controleurs, true)) {
                    $famille[$classe] = true;
                }
            }
        }
        // Plancher : une famille vide passerait pour un vert.
        $this->assertArrayHasKey(AgentProfileController::class, $famille);
        $this->assertArrayHasKey(LeaseDepositRefundController::class, $famille);

        $oubliees = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $action = ProtectedActions::normalize($route->getActionName());
            if (! isset($famille[explode('@', $action)[0]]) || array_diff($route->methods(), ['GET', 'HEAD', 'OPTIONS']) === []) {
                continue;
            }
            if (! in_array($action, ProtectedActions::AGENCY_TWO_FACTOR, true)
                && ! array_key_exists($action, ProtectedActions::AGENCY_TWO_FACTOR_WHEN)
                && ! array_key_exists($action, ProtectedActions::EXEMPT)) {
                $oubliees[] = implode('|', $route->methods()).' '.$route->uri()." → {$action}";
            }
        }

        $this->assertSame([], $oubliees, "Route mutante d'une famille protégée absente de ProtectedActions :\n".implode("\n", $oubliees));
    }

    public function test_chaque_entree_resout_une_route_enregistree(): void
    {
        $enregistrees = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $enregistrees[ProtectedActions::normalize($route->getActionName())] = true;
        }

        $entrees = [
            ...ProtectedActions::AGENCY_TWO_FACTOR,
            ...array_keys(ProtectedActions::AGENCY_TWO_FACTOR_WHEN),
            ...ProtectedActions::STEP_UP,
            ...ProtectedActions::STEP_UP_FOR_PLATFORM,
            ...ProtectedActions::PLATFORM_TWO_FACTOR,
            ...array_keys(ProtectedActions::PLATFORM_TWO_FACTOR_EXEMPT),
            ...array_keys(ProtectedActions::EXEMPT),
            ...array_keys(ProtectedActions::PLATFORM_POWER_EXEMPT),
            ...array_keys(ProtectedActions::PLATFORM_ANY_ROUTE_EXEMPT),
        ];
        $orphelines = array_values(array_filter($entrees, fn (string $e) => ! isset($enregistrees[$e])));

        $this->assertSame([], $orphelines, "Entrée de ProtectedActions qui ne résout aucune route :\n".implode("\n", $orphelines));
    }

    /**
     * Vérification adverse B1 : `PUT /api/users/{u}/role` fabriquait un super-admin hors de
     * `/api/admin/*`, sans 2FA ni step-up. On ne liste pas ces contrôleurs à la main : on les
     * TROUVE, par ce que leur code écrit — un profil plateforme, ou un compte rendu actif.
     * Toute route mutante de l'un d'eux, quel que soit son fichier, figure dans une liste de
     * step-up ou dans l'exemption motivée.
     */
    public function test_toute_action_qui_confere_un_pouvoir_plateforme_exige_le_step_up(): void
    {
        $marqueurs = '/PlatformProfile::query\(\)->(firstOrNew|create|firstOrCreate|updateOrCreate|forceCreate)'
            .'|new PlatformProfile\b|[\'"]status[\'"]\s*=>\s*UserStatus::Active|SuperAdmin(Cooptation|Bootstrap)Service/';

        $conferent = [];
        $fichiers = new \RecursiveIteratorIterator(new \RecursiveDirectoryIterator(app_path('Http/Controllers')));
        foreach ($fichiers as $fichier) {
            if ($fichier->getExtension() !== 'php' || ! preg_match($marqueurs, file_get_contents($fichier->getPathname()))) {
                continue;
            }
            $relatif = substr($fichier->getPathname(), strlen(app_path()) + 1, -4);
            $conferent['App\\'.str_replace('/', '\\', $relatif)] = true;
        }
        // Plancher : la recherche qui ne trouve plus rien ne doit pas passer pour un vert.
        // TCK-600 (ADR-0047 §4) — `UserRoleController` ne confère plus de pouvoir plateforme (sa
        // branche `super_admin` est retirée) : le plancher passe à la cooptation.
        $this->assertArrayHasKey(SuperAdminInvitationController::class, $conferent);
        // TCK-600 (verif-600 m1) — réactiver un compte a quitté `UserAdminController` pour la console.
        $this->assertArrayHasKey(UserLifecycleController::class, $conferent);

        $oubliees = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $action = ProtectedActions::normalize($route->getActionName());
            if (! isset($conferent[explode('@', $action)[0]]) || array_diff($route->methods(), ['GET', 'HEAD', 'OPTIONS']) === []) {
                continue;
            }
            if (! ProtectedActions::requiresStepUp($action)
                && ! ProtectedActions::requiresStepUpForPlatform($action)
                && ! array_key_exists($action, ProtectedActions::PLATFORM_POWER_EXEMPT)) {
                $oubliees[] = implode('|', $route->methods()).' '.$route->uri()." → {$action}";
            }
        }

        $this->assertSame([], $oubliees, "Action qui confère un pouvoir plateforme sans step-up :\n".implode("\n", $oubliees));
    }

    /**
     * TCK-594 — le raccord du step-up sur les sorties d'argent : ce qui décide qu'un argent sort et
     * vers où (le second geste des quatre yeux, le marquage payé, le paiement d'une facture
     * d'intervention, les destinations du titulaire, les gestes plateforme). Une entrée retirée de
     * `STEP_UP` rougit ici ; `PayoutStepUpTest` en éprouve l'effet.
     */
    public function test_les_sorties_d_argent_exigent_le_step_up(): void
    {
        foreach ([
            PayoutController::class.'@approve',
            PayoutController::class.'@markProcessed',
            ServiceProviderBillController::class.'@pay',
            MePayoutMethodController::class.'@store',
            MePayoutMethodController::class.'@update',
            MePayoutMethodController::class.'@destroy',
            // VERIF-594 passe 4, P4-6 — qui vérifie une destination décide où l'argent part.
            PayoutMethodController::class.'@verify',
            PayoutMethodController::class.'@unverify', // TCK-3583
            PlatformPayoutController::class.'@approve',
            PlatformPayoutController::class.'@markPaid',
        ] as $action) {
            $this->assertTrue(ProtectedActions::requiresStepUp($action), "{$action} sans step-up");
        }
    }

    /**
     * TCK-3070 (audit 13, décision 6a) — le geste qui touche toute la plateforme : maintenance, tâches en échec, et
     * (relevé de TCK-3045) l'abonnement d'une agence. Une entrée retirée de `STEP_UP` rougit ici ;
     * `PlatformWideGestureStepUpTest` en éprouve l'effet, route par route.
     */
    public function test_les_gestes_de_toute_la_plateforme_exigent_le_step_up(): void
    {
        foreach ([
            'App\\Http\\Controllers\\Api\\Admin\\MaintenanceController@store',
            'App\\Http\\Controllers\\Api\\Admin\\MaintenanceController@destroy',
            'App\\Http\\Controllers\\Api\\Admin\\FailedJobController@retry',
            'App\\Http\\Controllers\\Api\\Admin\\FailedJobController@retryAll',
            'App\\Http\\Controllers\\Api\\Admin\\FailedJobController@destroy',
            'App\\Http\\Controllers\\Api\\Admin\\AgencySubscriptionController@store',
            'App\\Http\\Controllers\\Api\\Admin\\AgencySubscriptionController@cancel',
            'App\\Http\\Controllers\\Api\\Admin\\AgencySubscriptionController@updateOverrides',
        ] as $action) {
            $this->assertTrue(ProtectedActions::requiresStepUp($action), "{$action} sans step-up");
        }
    }

    /**
     * TCK-597 (verif-597 passe 3, M5) — la modération plateforme hors de `/api/admin/*` : toute
     * route mutante d'un contrôleur de `PLATFORM_TWO_FACTOR` y figure, ou dans
     * `PLATFORM_TWO_FACTOR_EXEMPT` avec sa raison. Retirer une entrée de la liste la fait tomber
     * hors des deux : rouge. Une action neuve du contrôleur (un nouveau geste de modération) aussi.
     */
    public function test_toute_route_mutante_de_la_moderation_plateforme_est_rangee(): void
    {
        $controleurs = [];
        foreach ([...ProtectedActions::PLATFORM_TWO_FACTOR, ...array_keys(ProtectedActions::PLATFORM_TWO_FACTOR_EXEMPT)] as $entree) {
            $controleurs[explode('@', $entree)[0]] = true;
        }
        // Plancher : une liste vidée ne doit pas passer pour un vert.
        $this->assertArrayHasKey(PropertyModerationController::class, $controleurs);
        $this->assertArrayHasKey(ReviewController::class, $controleurs);

        $oubliees = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            $action = ProtectedActions::normalize($route->getActionName());
            if (! isset($controleurs[explode('@', $action)[0]]) || array_diff($route->methods(), ['GET', 'HEAD', 'OPTIONS']) === []) {
                continue;
            }
            if (! ProtectedActions::requiresPlatformTwoFactor($action)
                && ! array_key_exists($action, ProtectedActions::PLATFORM_TWO_FACTOR_EXEMPT)) {
                $oubliees[] = implode('|', $route->methods()).' '.$route->uri()." → {$action}";
            }
        }

        $this->assertSame([], $oubliees, "Route de modération plateforme absente de PLATFORM_TWO_FACTOR :\n".implode("\n", $oubliees));
    }

    /**
     * TCK-609 AC2-bis (ADR-0033 §8, amendement du 2026-11-16 ; option (b) du porteur) — un compte
     * plateforme peut appeler toute route (depuis l'ADR-0144, `Gate::before` ne lui ouvre que la
     * console ; ailleurs, ses propres profils décident). Chaque route mutante sous `/api` servie par
     * un contrôleur est soit couverte par la console (`/api/admin/*`) ou par l'exemption structurelle de
     * `/api/auth/*` (le middleware n'y juge rien : on s'y enrôle), soit gardée par une liste, soit
     * rangée dans une exemption MOTIVÉE. Une liste qu'on oublie de compléter rougit ici, avec le
     * nom de la route.
     */
    public function test_toute_route_mutante_qu_un_profil_plateforme_atteint_est_rangee(): void
    {
        $this->assertContains(RequireTwoFactor::class, Route::getMiddlewareGroups()['api'] ?? [], 'RequireTwoFactor hors du groupe `api` : la garde ne dit plus rien.');

        // Plancher : un registre vidé, ou un parcours qui ne voit plus rien, ne passent pas pour un vert.
        $this->assertGreaterThan(100, count(ProtectedActions::PLATFORM_ANY_ROUTE_EXEMPT));
        $this->assertSame([], $this->routesPlateformeNonRangees());
        $this->assertTrue(ProtectedActions::requiresPlatformTwoFactor(ReviewController::class.'@reply'));
        $this->assertTrue(ProtectedActions::requiresAgencyTwoFactor(LeaseEarlyTerminationController::class.'@store'));
    }

    /** TCK-609 AC5 — l'ablation rendue permanente : une route mutante factice, rangée nulle part, rougit. */
    public function test_une_route_mutante_neuve_sans_decision_rougit_avec_son_nom(): void
    {
        Route::post('api/tck-609-factice/{id}', [ReviewController::class, 'tck609Factice']);
        Route::getRoutes()->refreshNameLookups();

        $this->assertContains(
            'POST api/tck-609-factice/{id} → '.ReviewController::class.'@tck609Factice',
            $this->routesPlateformeNonRangees(),
        );
    }

    /** TCK-609 — une exemption a un motif, et une action n'est pas à la fois gardée et exemptée. */
    public function test_le_registre_plateforme_est_motive_et_ne_contredit_aucune_liste(): void
    {
        $gardees = [
            ...ProtectedActions::AGENCY_TWO_FACTOR,
            ...array_keys(ProtectedActions::AGENCY_TWO_FACTOR_WHEN),
            ...ProtectedActions::STEP_UP,
            ...ProtectedActions::STEP_UP_FOR_PLATFORM,
            ...ProtectedActions::PLATFORM_TWO_FACTOR,
        ];
        $exemptees = [
            ...ProtectedActions::PLATFORM_ANY_ROUTE_EXEMPT,
            ...ProtectedActions::PLATFORM_TWO_FACTOR_EXEMPT,
            ...ProtectedActions::PLATFORM_POWER_EXEMPT,
        ];

        $vides = array_keys(array_filter($exemptees, fn (string $motif) => trim($motif) === ''));
        $this->assertSame([], $vides, "Exemption sans motif :\n".implode("\n", $vides));

        $contradictions = array_values(array_intersect($gardees, array_keys($exemptees)));
        $this->assertSame([], $contradictions, "Action à la fois gardée et exemptée :\n".implode("\n", $contradictions));
    }

    /** @return list<string> les routes mutantes sous `/api` qu'aucune liste ni exemption ne range */
    private function routesPlateformeNonRangees(): array
    {
        $rangees = array_fill_keys([
            ...ProtectedActions::AGENCY_TWO_FACTOR,
            ...array_keys(ProtectedActions::AGENCY_TWO_FACTOR_WHEN),
            ...ProtectedActions::STEP_UP,
            ...ProtectedActions::STEP_UP_FOR_PLATFORM,
            ...ProtectedActions::PLATFORM_TWO_FACTOR,
            ...array_keys(ProtectedActions::PLATFORM_TWO_FACTOR_EXEMPT),
            ...array_keys(ProtectedActions::PLATFORM_POWER_EXEMPT),
            ...array_keys(ProtectedActions::PLATFORM_ANY_ROUTE_EXEMPT),
        ], true);

        $oubliees = [];
        foreach (Route::getRoutes()->getRoutes() as $route) {
            if (array_diff($route->methods(), ['GET', 'HEAD', 'OPTIONS']) === []
                || ! str_starts_with($route->uri(), 'api/')
                || preg_match('#^api/(admin|auth)(/|$)#', $route->uri()) === 1
                || $route->getActionName() === 'Closure') {
                continue;
            }
            $action = ProtectedActions::normalize($route->getActionName());
            if (! isset($rangees[$action])) {
                $oubliees[] = implode('|', array_diff($route->methods(), ['HEAD'])).' '.$route->uri()." → {$action}";
            }
        }

        return $oubliees;
    }

    public function test_les_alias_sans_nom_sont_couverts(): void
    {
        $sansNom = collect(Route::getRoutes()->getRoutes())
            // `generated::…` : le nom que le cache de routes donne à une route sans nom (la suite le charge, TCK-3096).
            ->filter(fn (RouteDefinition $r) => $r->getName() === null || str_starts_with($r->getName(), 'generated::'))
            ->filter(fn (RouteDefinition $r) => in_array($r->uri(), [
                'api/integrations/{integration}',
                'api/agencies/{agency}',
                'api/agencies/{agency}/roles/{role}',
            ], true))
            ->map(fn (RouteDefinition $r) => ProtectedActions::normalize($r->getActionName()))
            ->values();

        $this->assertCount(3, $sansNom);
        foreach ($sansNom as $action) {
            $this->assertTrue(ProtectedActions::requiresAgencyTwoFactor($action), $action);
        }
    }

    /** @return list<RouteDefinition> */
    private function routesDeclareesPar(string $fichier): array
    {
        $chemin = base_path("routes/api/{$fichier}");
        $this->assertFileExists($chemin, "Famille protégée sans fichier de routes : {$fichier}");

        $original = Route::getFacadeRoot();
        $routeur = new Router($this->app['events'], $this->app);
        Route::swap($routeur);
        try {
            $routeur->prefix('api')->group($chemin);
        } finally {
            Route::swap($original);
        }

        return $routeur->getRoutes()->getRoutes();
    }
}
