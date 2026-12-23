<?php

namespace App\Http\Middleware;

use App\Services\Admin\ImpersonationService;
use App\Services\Profiles\ActiveProfileResolver;
use App\Services\Profiles\DernierEspaceRetenu;
use Closure;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Laravel\Sanctum\PersonalAccessToken;
use Symfony\Component\HttpFoundation\Response;

/**
 * Resolves the **active profile** for the authenticated request. Resolution
 * order:
 *
 *   1. Explicit signal — `X-Profile-Id` header or `?profile_id` query.
 *      A value that doesn't match a profile owned by the user → 403.
 *   2. Soft hint — `X-Active-Profile-Hint` header. Silently ignored if
 *      invalid. Used by SSR fetchers that forward the browser-bound
 *      `active_profile_id` cookie value as a header.
 *      TCK-3208 (ADR-0004, amendement du 2026-12-23) — sauf pour une écriture : si l'indice
 *      désigne un profil du compte qui a cessé d'être actif, 409 `profile.no_longer_active`.
 *      Les niveaux suivants la rangeraient dans une autre agence que celle de l'écran.
 *   3. Cookie `active_profile_id` — silently ignored if invalid.
 *   4. Dernier espace retenu — `users.metadata.last_active_profile`, écrit par
 *      `PATCH /api/me/active-profile` sous `remember` (TCK-2620, ADR-0004,
 *      amendement du 2026-11-10). Silently ignored if the profile is no longer
 *      an active profile of the account; never read under an impersonation
 *      token (ADR-0055).
 *   5. Auto-bascule — if the user holds profiles in exactly one agency, pick
 *      one. Multi-agence : no auto-bascule (security explicit). TCK-2800 — a
 *      single active profile with no agency (service provider) is picked too.
 *   6. None — a super_admin without an agency profile is a plain account in
 *      `/app` (ADR-0144) ; the console judges its own requests on
 *      `User::agitEnConsole()`, never on the active profile.
 *
 * Stored on the request so downstream code can call `$request->activeProfile()`
 * and `$request->user()->activeProfile()` without re-resolving.
 *
 * TCK-278 — Post-cutover, ce middleware ne touche plus à spatie. L'autorisation
 * passe par les profils (`canActAt` / `isXxxAt`).
 */
class ResolveActiveProfile
{
    /**
     * TCK-3208 — les écritures qui n'écrivent pas dans l'agence du profil actif : un indice perdu y reste muet. S'y
     * ajoute toute route sans `auth:sanctum` ({@see self::ecritDansUneAgence()}).
     *
     *  - `api/broadcasting/auth` autorise un canal et n'écrit rien ;
     *  - `api/admin/*` est la console, qui ne se juge jamais sur le profil actif (ADR-0144) ;
     *  - les parcours d'accueil ouvrent ou terminent un AUTRE espace que celui de l'indice : les refuser fermerait
     *    la porte à qui vient de quitter son agence.
     */
    private const SANS_AGENCE = [
        'api/auth/*', 'api/me', 'api/me/*', 'api/public/*',
        'api/broadcasting/auth',
        'api/admin/*',
        'api/host/individual/*', 'api/*/onboard/complete',
    ];

    public function __construct(
        private readonly ActiveProfileResolver $resolver,
        private readonly DernierEspaceRetenu $dernierEspace,
    ) {}

    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();
        if (! $user && $request->bearerToken()) {
            try {
                $user = $request->user('sanctum');
            } catch (AuthenticationException) {
                $user = null;
            }

            // Propagate the Sanctum-resolved user to the default guard so
            // `$request->user()` (and `auth()->user()`) return it for the
            // rest of the request, even on routes that aren't wrapped in
            // `auth:sanctum` (eg. public optional-auth endpoints like the
            // property visit-request / review-eligibility / contact-lead).
            // Without this, the controller sees an anonymous request and
            // enforces the guest validation rules (TCK-179).
            if ($user !== null) {
                Auth::setUser($user);
            }
        }

        if (! $user) {
            return $next($request);
        }

        // TCK-711 (piste P02.03) — le profil plateforme se lit ICI, une fois par requête : sans cela,
        // `Gate::before` (`isSuperAdmin()`), chaque ligne de `LeaseResource` et les middlewares 2FA
        // le relisaient chacun. `load()` et non `loadMissing()` : l'instance peut survivre d'une
        // requête à l'autre (en test, le garde d'authentification la conserve), et une révocation
        // doit prendre effet à la requête suivante. Sans contrainte `active()` : `user_id` est
        // unique, et `isActive()` tranche.
        $user->load('platformProfile');

        // ADR-0144 § 4 et § 6 — plus de branche à part pour le super-admin : dans `/app`, il est résolu comme
        // tout compte, sur ses seuls profils (la vue plateforme se juge sur la console, `User::agitEnConsole()`).

        $explicit = $request->header('X-Profile-Id') ?? $request->query('profile_id');
        if ($explicit !== null && $explicit !== '') {
            $profile = $this->resolver->resolve((string) $explicit, $user);
            if ($profile === null) {
                abort_code(403, 'profile.not_accessible');
            }
            $this->bind($request, $user, $profile);

            return $next($request);
        }

        $hint = $request->header('X-Active-Profile-Hint');
        if (is_string($hint) && $hint !== '') {
            $profile = $this->resolver->resolve($hint, $user);
            if ($profile !== null) {
                $this->bind($request, $user, $profile);

                return $next($request);
            }
            abort_code_if(
                $this->ecritDansUneAgence($request) && $this->resolver->aCesseDEtreActif($hint, $user),
                409,
                'profile.no_longer_active',
            );
        }

        $cookie = $request->cookie('active_profile_id');
        if (is_string($cookie) && $cookie !== '') {
            $profile = $this->resolver->resolve($cookie, $user);
            if ($profile !== null) {
                $this->bind($request, $user, $profile);

                return $next($request);
            }
        }

        // TCK-2620 (ADR-0004, amendement du 2026-11-10) — le dernier espace retenu sur le compte. Une
        // mémoire, pas un signal explicite : jugé par `resolve()` comme le cookie (profil du compte,
        // encore actif), ignoré sans 403 sinon. Lu sur `users.metadata`, déjà chargé : aucune requête
        // de plus sans valeur retenue. Jamais sous impersonation : la consultation voit l'espace que
        // les règles d'avant lui donnent, pas celui que la personne consultée a retenu.
        $retenu = $this->dernierEspace->lire($user);
        if ($retenu !== null && ! $this->sousImpersonation($user)) {
            $profile = $this->resolver->resolve($retenu, $user);
            if ($profile !== null) {
                $this->bind($request, $user, $profile);

                return $next($request);
            }
        }

        // TCK-278 — Auto-bascule : tolère plusieurs profils dans la même
        // agence (multi-rôles agent+owner) ; multi-agences reste sans
        // auto-bascule (sécurité explicite, le user doit choisir).
        //
        // TCK-587 (ADR-0031 §3) — seuls les profils ACTIFS comptent, comme sur le chemin explicite
        // (`ActiveProfileResolver::resolve()`). Sans ce filtre, un agent suspendu de sa seule agence
        // y était rebasculé à chaque requête et en gardait le périmètre.
        $profiles = $user->profiles()
            ->filter(fn ($p) => ActiveProfileResolver::isActiveProfile($p))
            ->values();
        if ($profiles->isNotEmpty()) {
            $agencyIds = $profiles
                ->map(fn ($p) => $p->agency_id ?? null)
                ->filter()
                ->unique()
                ->values();

            if ($agencyIds->count() === 1) {
                // TCK-2479 — `first()` dans l'ordre de `HasProfiles::profiles()` (bailleur,
                // agent, admin) ; le front retient le même sans profil actif lisible :
                // `takussan-web/src/lib/navigation/personas.ts`, `TYPE_DOMINANT`.
                $this->bind($request, $user, $profiles->first());
            } elseif ($profiles->count() === 1) {
                // TCK-2800 — un seul profil actif, et (sinon la branche du dessus l'aurait pris)
                // sans agence : le prestataire, porté par le compte. Il est le profil par défaut.
                // Sans cette branche, la connexion, qui efface le cookie, le laissait sans profil
                // lié (« Vos pièces » vide). Aucune agence ne s'ouvre : `User::agency_id` reste
                // `null`, et le même profil était déjà liable par cookie ou `X-Profile-Id`.
                // Plusieurs agences (ou plusieurs profils sans agence) : toujours rien.
                $this->bind($request, $user, $profiles->first());
            }
        }

        return $next($request);
    }

    private function ecritDansUneAgence(Request $request): bool
    {
        return ! $request->isMethodSafe()
            && ! $request->is(...self::SANS_AGENCE)
            && in_array('auth:sanctum', $request->route()?->gatherMiddleware() ?? [], true);
    }

    private function sousImpersonation($user): bool
    {
        $token = method_exists($user, 'currentAccessToken') ? $user->currentAccessToken() : null;

        return $token instanceof PersonalAccessToken && ImpersonationService::isImpersonationToken($token);
    }

    private function bind(Request $request, $user, $profile): void
    {
        $request->attributes->set('active_profile', $profile);
        // TCK-278 — Plus de team context spatie.
    }
}
