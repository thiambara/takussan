<?php

namespace App\Http\Controllers\Api\Auth;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Requests\Auth\UpdateProfileRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\Auth\AuthRefusal;
use App\Services\Auth\LastLoginRecorder;
use App\Services\Auth\LoginLock;
use App\Services\Auth\PhoneChangeGuard;
use App\Services\Auth\SessionTokenIssuer;
use App\Services\Auth\TwoFactorService;
use App\Services\Media\AvatarReencode;
use App\Services\Media\DepotEnTransaction;
use App\Services\Privacy\ConsentLedger;
use Illuminate\Auth\Events\Registered;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cookie;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class AuthController extends Controller
{
    public function __construct(
        private readonly TwoFactorService $twoFactorService,
        private readonly SessionTokenIssuer $tokens,
        private readonly LoginLock $lock,
    ) {}

    public function register(RegisterRequest $request): JsonResponse
    {
        // TCK-537 (AC1) — le compte et la preuve de son consentement naissent ensemble, ou pas du tout.
        $user = DB::transaction(function () use ($request): User {
            $user = User::create([
                // TCK-2605 — facultatifs : absents, ils s'écrivent `''`, comme
                // `PhoneLoginService::createAccount()` ; l'étape prénom les demande ensuite.
                'first_name' => (string) ($request->validated('first_name') ?? ''),
                'last_name' => (string) ($request->validated('last_name') ?? ''),
                'email' => $request->email,
                'password' => $request->password,
                // TCK-689 (P11.01) — la langue négociée par `SetLocaleMiddleware` (le front envoie
                // celle qu'il affiche), comme `PhoneLoginService::createAccount()` : sans elle, la
                // colonne gardait son défaut `fr`, et toutes les notifications partaient en français.
                'preferred_language' => app()->getLocale(),
            ]);
            app(ConsentLedger::class)->record($user, ConsentLedger::CONTEXT_REGISTER, $request->ip());

            return $user;
        });

        // TCK-272 — ce mot de passe a été CHOISI par l'utilisateur, il le
        // connaît : le step-up de suppression de compte peut le lui
        // redemander. Les mots de passe machine (OAuth, invitation sans mot
        // de passe, provisioning) laissent volontairement ce champ à NULL.
        $user->markPasswordAsSet();

        event(new Registered($user));

        // TCK-589 (4.2) — l'inscription CONNECTE. `a4c01808` avait retiré le jeton
        // (« user must verify email first »), mais aucune route n'exige
        // `email_verified_at` et le même compte se connectait aussitôt par
        // `/auth/login` : le front appelait `openSession(undefined, …)` et
        // `set-token` sans jeton EFFAÇAIT le cookie.
        $issued = $this->tokens->issue($user, 'auth_token');

        return $this->json([
            'message' => __('auth.registration_successful'),
            'token' => $issued['token'],
            'expires_at' => $this->instant($issued['expires_at']),
            // TCK-633 (lot C, tour 2) — les clés « pour soi » comme `/api/auth/me` ; `fresh()` :
            // relu en base, avec les défauts de colonne (`secondary_phone_whatsapp`).
            'user' => UserResource::pourSoi($user->fresh()),
        ], 201);
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $user = User::where('email', $request->input('email'))->first();

        // TCK-589 (contrainte 5 bis) — le verrou se lit AVANT le mot de passe :
        // le bon mot de passe n'y échappe pas.
        // Vérification adverse m3 — une adresse inconnue a son compteur leurre : même seuil,
        // même 423. Le verrou ne dit plus si une adresse est inscrite.
        $email = (string) $request->input('email');
        if ($user ? $this->lock->isLocked($user) : $this->lock->isUnknownEmailLocked($email)) {
            return AuthRefusal::response(423, 'account_locked', 'auth.account.locked');
        }

        if (! $user || ! Hash::check($request->input('password'), $user->password)) {
            $user
                ? $this->lock->recordFailure($user)
                : $this->lock->recordUnknownEmailFailure($email);

            return $this->json(['message' => __('auth.failed')], 401);
        }

        // TCK-589 (4.1) — un compte bloqué ne se reconnecte plus. Jugé APRÈS le mot
        // de passe : le statut d'un compte ne se révèle qu'à qui en a le secret.
        if (! $user->canOpenSession()) {
            return AuthRefusal::response(403, 'account_blocked', 'auth.account.blocked');
        }

        // Password OK — challenge for 2FA if enabled. The caller must repost
        // with either a valid TOTP code or a single-use recovery code.
        if ($user->two_factor_enabled) {
            $code = $request->input('two_factor_code');
            $recovery = $request->input('recovery_code');

            if (! $code && ! $recovery) {
                return $this->json([
                    'requires_2fa' => true,
                    'message' => __('auth.two_factor_required'),
                ], 200);
            }

            $authorized = false;
            if ($code) {
                // verifyCodeForUser enforces single-use: a code already
                // accepted within the ±30 s window cannot be replayed.
                $authorized = $this->twoFactorService->verifyCodeForUser(
                    $user,
                    $user->two_factor_secret,
                    (string) $code,
                );
            }
            if (! $authorized && $recovery) {
                $authorized = $this->twoFactorService->verifyRecoveryCode($user, (string) $recovery);
            }

            if (! $authorized) {
                $this->lock->recordFailure($user);

                return $this->json([
                    'requires_2fa' => true,
                    'message' => __('auth.two_factor_invalid'),
                ], 401);
            }
        }

        $this->lock->clear($user);
        Auth::setUser($user);
        // TCK-2926 (ADR-0124 § 3) — la dernière connexion : l'heure, la famille d'appareil, la ville seule.
        app(LastLoginRecorder::class)->record($user, $request);

        $tokenName = (string) ($request->input('device_name') ?: 'auth_token');
        // Un TOTP vient d'être saisi : le jeton naît avec un step-up de 10 min.
        $issued = $this->tokens->issue($user, $tokenName, twoFactorJustVerified: (bool) $user->two_factor_enabled);

        return $this->json([
            'token' => $issued['token'],
            'expires_at' => $this->instant($issued['expires_at']),
            'user' => new UserResource($user),
        ]);
    }

    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()->delete();

        // Expire the active-profile cookie so a subsequent login on a shared
        // device doesn't inherit the previous user's selection (and so the
        // next anonymous request to backend stops carrying it around).
        return $this->json(['message' => __('auth.logout_successful')])
            ->withCookie(Cookie::forget('active_profile_id'));
    }

    public function me(Request $request): JsonResponse
    {
        return $this->json(new UserResource($request->user()));
    }

    public function updateProfile(UpdateProfileRequest $request, PhoneChangeGuard $phoneChange): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        $data = $request->only(['first_name', 'last_name', 'bio']);
        if (array_key_exists('last_name', $data)) {
            $data['last_name'] = (string) $data['last_name'];
        }
        $remplace = null;

        // TCK-632 — ajouter une adresse, ou corriger une adresse jamais vérifiée, est libre ;
        // remplacer une adresse VÉRIFIÉE ne l'est pas. Elle ouvre le compte (mot de passe
        // oublié) au même titre qu'un numéro vérifié, et aucune preuve sur l'ancienne boîte
        // n'existe encore : refusé, plutôt qu'accordé sur la seule session (cf. PhoneChangeGuard).
        $nouvelleAdresse = $request->has('email') && $request->input('email') !== $user->email ? (string) $request->input('email') : null;
        $jugerLAdresse = static fn () => abort_code_if(
            $nouvelleAdresse !== null && $user->email !== null && $user->hasVerifiedEmail(),
            403,
            'email.change_requires_proof',
        );

        // TCK-633 (lot C) — les cases WhatsApp, une par numéro, et l'affichage du second (TCK-3326). `boolean()` lit aussi bien le
        // JSON (`true`) que le FormData du profil (`'1'`).
        foreach (['phone_whatsapp', 'secondary_phone_whatsapp', 'secondary_phone_on_listings'] as $case) {
            if ($request->has($case)) {
                $data[$case] = $request->boolean($case);
            }
        }

        if ($request->has('phone')) {
            $newPhone = $request->input('phone');
            $newPhone = $newPhone === '' ? null : $newPhone;
            // TCK-137 — changer le numéro réinitialise le statut de vérification.
            // Le contrôleur fait foi (pas de cast model) pour rester explicite.
            if ($user->phone !== $newPhone) {
                // TCK-589 p3-1 — remplacer (ou retirer) un numéro VÉRIFIÉ exige une preuve
                // sur le facteur en place ; rien n'est écrit sans elle.
                if ($phoneChange->replacesVerified($user, $newPhone)) {
                    // TCK-3640 (P308.06) — l'adresse refusée ne coûte pas la preuve du numéro.
                    $phoneChange->authorize($request, $user, $jugerLAdresse);
                    $remplace = (string) $user->phone;
                }
                $data['phone'] = $newPhone;
                $data['phone_verified_at'] = null;
            }
        }

        $jugerLAdresse();

        if ($request->boolean('avatar_remove')) {
            $user->clearMediaCollection('avatar');
        }

        if ($request->hasFile('avatar')) {
            // TCK-762 (P10.05) — réencodé : l'avatar est public, et l'EXIF d'un selfie porte sa
            // position GPS.
            $avatar = $request->file('avatar');
            DepotEnTransaction::ranger(fn (string $uuid) => $user
                ->addMedia(AvatarReencode::sansMetadonnees($avatar))
                ->withProperties(['uuid' => $uuid])
                ->usingName(pathinfo($avatar->getClientOriginalName(), PATHINFO_FILENAME))
                ->usingFileName(AvatarReencode::nomDeFichier($avatar))
                ->toMediaCollection('avatar'));
        }

        if ($nouvelleAdresse !== null) {
            // `email_verified_at` n'est pas assignable en masse, et c'est voulu.
            $user->forceFill(['email' => $nouvelleAdresse, 'email_verified_at' => null]);
        }
        $user->update($data);
        // TCK-633 (lot C, tour 3) — une réponse WhatsApp redonnée IDENTIQUE à l'ancienne avec le
        // nouveau numéro n'est pas « dirty » : le hook de `User` l'a remise à `null` en changeant
        // de numéro. Elle vaut pourtant pour lui : on la réécrit, numéro déjà posé.
        if ($request->has('phone_whatsapp') && $user->phone_whatsapp !== $request->boolean('phone_whatsapp')) {
            $user->forceFill(['phone_whatsapp' => $request->boolean('phone_whatsapp')])->save();
        }
        if ($remplace !== null) {
            $phoneChange->notifyReplaced($user, $remplace);
        }
        if ($nouvelleAdresse !== null) {
            $user->sendEmailVerificationNotification();
        }

        return $this->json(new UserResource($user->fresh()));
    }
}
