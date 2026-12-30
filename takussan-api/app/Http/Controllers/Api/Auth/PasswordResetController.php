<?php

namespace App\Http\Controllers\Api\Auth;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Auth\ForgotPasswordPasswordResetRequest;
use App\Http\Requests\Auth\ResetPasswordPasswordResetRequest;
use App\Models\User;
use App\Services\Auth\AccountTokenRevoker;
use App\Services\Auth\ComptesSociaux;
use App\Support\CaseInsensitive;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Password;

use function Illuminate\Support\defer;

class PasswordResetController extends Controller
{
    public function forgotPassword(ForgotPasswordPasswordResetRequest $request): JsonResponse
    {
        $request->merge(['email' => CaseInsensitive::fold(trim((string) $request->input('email')))]);

        // r1 de la contre-vérification de 861535de2 (TCK-2606) — l'existence d'un compte se lisait au
        // temps de réponse : pour une adresse connue, `sendResetLink` hache le jeton (bcrypt, 12 tours
        // en production) et l'écrit en base avant de répondre — 360 à 425 ms, contre 207 à 213 pour
        // une adresse inconnue. L'envoi part donc APRÈS la réponse (`defer`, que FrankenPHP 1.13.2
        // honore : `fastcgi_finish_request` y existe et rend la réponse avant la suite du script,
        // mesuré) ; la réponse ne dépend plus que du format de l'adresse et du débit (`throttle`).
        $identifiants = $request->only('email');
        defer(fn () => Password::sendResetLink($identifiants));

        return $this->json(['message' => __('messages.password_reset_link_sent')]);
    }

    public function resetPassword(ResetPasswordPasswordResetRequest $request): JsonResponse
    {

        $data = $request->only('email', 'password', 'password_confirmation', 'token');
        $data['email'] = CaseInsensitive::fold(trim((string) $data['email']));

        $status = Password::broker($this->jeuDeJetons($request->boolean('activation'), $data['email']))->reset(
            $data,
            function ($user, string $password) {
                // TCK-272 — `password_set_at` marque un mot de passe CHOISI.
                // C'est le seul chemin par lequel un compte provisionné
                // (OAuth, invitation, plateforme) acquiert un mot de passe
                // qu'il connaît : il repasse donc sur le step-up par mot de
                // passe dès ce reset.
                $user->forceFill([
                    'password' => Hash::make($password),
                    'password_set_at' => now(),
                ])->save();
                // TCK-617 — les jetons ET les liens d'agenda : un lien créé avec une session volée
                // ne survit pas à la reprise du compte.
                app(AccountTokenRevoker::class)->revokeAll($user);
                // P296.06 (TCK-3602) — ni un compte Google ou Facebook posé sur une adresse jamais vérifiée.
                app(ComptesSociaux::class)->detacherApresReinitialisation($user);
            }
        );

        // TCK-2026 (P192.01) — un code stable, et le texte de l'API dans la langue négociée : le
        // courtier rend des clés `passwords.*` qu'aucune langue du dépôt ne traduit, et le repli
        // `en` affichait la phrase anglaise du cadriciel. Tout refus rend le même code : une
        // adresse sans compte (`passwords.user`) répond comme un jeton faux, pour ne pas dire si
        // le compte existe (décision du porteur, comme `forgotPassword`). `passwords.throttled`
        // n'est rendu que par `sendResetLink`, jamais par `reset`.
        abort_code_unless($status === Password::PASSWORD_RESET, 422, 'password_reset.invalid_link');

        return $this->json(['message' => __('messages.password_reset_done')]);
    }

    /**
     * TCK-781 (P15.07) — le lien d'activation du gérant provisionné porte `activation=1` et vaut
     * 7 jours (`auth.passwords.activations`). Ce jeu de jetons ne juge que le jeton d'un compte
     * qui n'a jamais choisi de mot de passe : présenté par un compte qui en a un, le drapeau ne
     * fait pas vivre une réinitialisation ordinaire au-delà de ses 60 minutes. `null` : le jeu
     * par défaut.
     */
    private function jeuDeJetons(bool $activation, string $email): ?string
    {
        if ($activation) {
            $user = User::query()->where('email', $email)->first();
            if ($user !== null && ! $user->hasUsablePassword()) {
                return 'activations';
            }
        }

        return null;
    }
}
