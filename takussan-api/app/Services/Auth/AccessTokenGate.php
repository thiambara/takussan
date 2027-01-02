<?php

namespace App\Services\Auth;

use App\Models\User;
use App\Services\Admin\ImpersonationService;
use Illuminate\Support\Carbon;
use Laravel\Sanctum\PersonalAccessToken;
use Laravel\Sanctum\Sanctum;

/**
 * TCK-589 — le rappel UNIQUE de `Sanctum::authenticateAccessTokensUsing`.
 *
 * ⚠ Un second appel à `authenticateAccessTokensUsing` écrase le premier sans
 * bruit. TCK-600 revendique le même rappel (refus des jetons d'un compte
 * `Blocked` / `Deleted`) : toute clause nouvelle s'AJOUTE ici, jamais dans un
 * autre appel. Les gardes : `BlockedAccountAuthenticationTest`,
 * `TokenLifetimeTest` (TCK-589) et `BlockedUserTokenRejectedTest` (TCK-600).
 *
 * Sanctum a déjà jugé `expires_at` et la durée absolue `sanctum.expiration`
 * (sur `created_at`, jetons hérités compris) : `$isValid` les porte.
 */
class AccessTokenGate
{
    /** La précision, en secondes, de la dernière activité d'un jeton. */
    private const PRECISION_DE_L_ACTIVITE = 60;

    public static function register(): void
    {
        // TCK-4104 — Sanctum écrivait `last_used_at` à CHAQUE appel : une écriture validée par lecture, et les appels d'une
        // même page attendaient tous la même ligne. À la minute près : l'inactivité se compte par demi-heures au plus court.
        PersonalAccessToken::updating(static function (PersonalAccessToken $token): ?false {
            $vu = $token->getOriginal('last_used_at');

            return $vu !== null && array_keys($token->getDirty()) === ['last_used_at']
                && Carbon::parse($vu)->diffInSeconds(now(), true) < self::PRECISION_DE_L_ACTIVITE ? false : null;
        });

        Sanctum::authenticateAccessTokensUsing(
            fn (PersonalAccessToken $token, bool $isValid): bool => app(self::class)->allows($token, $isValid),
        );
    }

    public function allows(PersonalAccessToken $token, bool $isValid): bool
    {
        if (! $isValid) {
            return false;
        }

        // Un compte bloqué ou supprimé perd ses jetons déjà émis : le blocage
        // les supprime, mais un jeton qui aurait survécu ne doit rien rouvrir.
        $user = $token->tokenable;
        if ($user instanceof User && ! $user->canOpenSession()) {
            return false;
        }

        // TCK-600 (ADR-0055 §2) — un jeton d'impersonation ne vaut que tant que sa session est
        // ouverte et que son opérateur est toujours un `super_admin` actif : retirer ou bloquer
        // l'opérateur coupe le jeton à la requête suivante, avant même la fermeture de la session.
        if (ImpersonationService::isImpersonationToken($token)
            && ! app(ImpersonationService::class)->tokenIsValid($token)) {
            return false;
        }

        // Inactivité : le jeton hérité (sans borne propre) prend celle de tout compte.
        $idle = (int) ($token->idle_timeout_minutes ?? config('auth.sessions.idle_minutes'));
        $lastSeen = Carbon::parse($token->last_used_at ?? $token->created_at);

        return $idle <= 0 || $lastSeen->copy()->addMinutes($idle)->isFuture();
    }
}
