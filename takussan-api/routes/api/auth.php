<?php

use App\Http\Controllers\Api\Auth\AccountDeletionController;
use App\Http\Controllers\Api\Auth\AuthController;
use App\Http\Controllers\Api\Auth\EmailVerificationController;
use App\Http\Controllers\Api\Auth\FacebookOAuthController;
use App\Http\Controllers\Api\Auth\LinkedAccountController;
use App\Http\Controllers\Api\Auth\OAuthController;
use App\Http\Controllers\Api\Auth\OAuthProviderController;
use App\Http\Controllers\Api\Auth\OAuthTwoFactorController;
use App\Http\Controllers\Api\Auth\PasswordResetController;
use App\Http\Controllers\Api\Auth\PhoneLoginController;
use App\Http\Controllers\Api\Auth\PhoneVerificationController;
use App\Http\Controllers\Api\Auth\SecondaryPhoneController;
use App\Http\Controllers\Api\Auth\SessionController;
use App\Http\Controllers\Api\Auth\SuperAdminTwoFactorController;
use App\Http\Controllers\Api\Auth\TwoFactorController;
use App\Services\Auth\OAuthProvisioningService;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| Auth Routes (P0)
|--------------------------------------------------------------------------
*/

// Public routes
Route::prefix('auth')->group(function () {
    Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:auth-register');
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:auth-login');

    // TCK-589 (ADR-0033) — entrée par téléphone : le code SMS remplace le mot de
    // passe. 404 tant que `auth.phone_login.enabled` est éteint.
    Route::post('/phone/request-code', [PhoneLoginController::class, 'requestCode'])
        ->middleware('throttle:auth-phone-send')
        ->name('auth.phone.request-code');
    Route::post('/phone/verify-code', [PhoneLoginController::class, 'verifyCode'])
        ->middleware('throttle:auth-phone-verify')
        ->name('auth.phone.verify-code');

    Route::post('/forgot-password', [PasswordResetController::class, 'forgotPassword'])
        ->middleware('throttle:auth-password')
        ->name('password.email');
    Route::post('/reset-password', [PasswordResetController::class, 'resetPassword'])
        ->middleware('throttle:auth-password')
        ->name('password.update');

    // TCK-624 — hors session : le lien s'ouvre là où la boîte est relevée, souvent un autre
    // appareil. La signature et le hash de l'adresse font la preuve (`VerifyEmailLinkRequest`).
    // TCK-3184 (P264.04) — en `POST`, sur un geste : ouvrir le lien (robot de messagerie, aperçu) ne vérifie rien. La
    // signature ne porte pas la méthode : les liens déjà envoyés servent encore.
    Route::post('/verify-email/{id}/{hash}', [EmailVerificationController::class, 'verify'])
        ->middleware(['signed:relative', 'throttle:6,1,verify-email'])
        ->name('verification.verify');
});

// Authenticated routes
Route::prefix('auth')->middleware('auth:sanctum')->group(function () {
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/me', [AuthController::class, 'me']);
    Route::put('/profile', [AuthController::class, 'updateProfile']);

    // Email verification — le lien lui-même est public (plus haut, TCK-624).
    Route::post('/email/resend', [EmailVerificationController::class, 'resend'])
        ->middleware('throttle:6,1')
        ->name('verification.send');

    // Phone verification
    // OTP entry is rate-limited to curb brute force on the 6-digit code
    // (1 000 000 combinations — at 5/min an attacker would still need
    // ~3 800 hours on average, further capped by the 5-min TTL of each
    // OTP).
    Route::post('/phone/verify-otp', [PhoneVerificationController::class, 'verify'])->middleware('throttle:5,1');
    // Vérification adverse M3 — le limiteur de `request-code` aussi, par numéro DESTINATAIRE
    // (celui du corps, sinon celui du compte) et par IP : `throttle:3,1` par compte ne bornait
    // rien, chaque compte neuf visant un numéro neuf. Les assistants d'onboarding passent ici.
    Route::post('/phone/send-otp', [PhoneVerificationController::class, 'resend'])->middleware(['throttle:3,1', 'throttle:auth-phone-send']);
    // TCK-589 p3-1 — un code à l'ANCIEN numéro vérifié, preuve exigée pour le remplacer. Mêmes
    // bornes que `send-otp` : sans corps, `auth-phone-send` compte sur le numéro du compte.
    Route::post('/phone/change-code', [PhoneVerificationController::class, 'changeCode'])
        ->middleware(['throttle:3,1', 'throttle:auth-phone-send'])
        ->name('auth.phone.change-code');

    // TCK-633 (lot C) — le second numéro : jamais un identifiant de connexion (le login par
    // téléphone ne lit que `phone`). Mêmes bornes que `send-otp` : `auth-phone-send` par IP, et
    // la borne par numéro (`PhoneSendQuota`) appliquée par le contrôleur au second numéro.
    Route::post('/secondary-phone/send-otp', [SecondaryPhoneController::class, 'sendOtp'])
        ->middleware(['throttle:3,1', 'throttle:auth-phone-send'])
        ->name('auth.secondary-phone.send-otp');
    Route::post('/secondary-phone/verify', [SecondaryPhoneController::class, 'verify'])
        ->middleware('throttle:5,1')
        ->name('auth.secondary-phone.verify');
    Route::delete('/secondary-phone', [SecondaryPhoneController::class, 'destroy'])
        ->name('auth.secondary-phone.destroy');

    // Two-factor authentication
    // /confirm and /disable both gate on a 6-digit TOTP (or password on
    // /disable). Without throttling, an attacker with a stolen session
    // cookie could brute-force the 10^6 keyspace in minutes — TOTP's
    // ±30 s window extends the valid range and makes this realistic.
    Route::post('/two-factor/enable', [TwoFactorController::class, 'enable']);
    // TCK-078 — QR as inline SVG, replaces api.qrserver.com.
    Route::get('/two-factor/qr', [TwoFactorController::class, 'qr']);
    Route::post('/two-factor/confirm', [TwoFactorController::class, 'confirm'])->middleware('throttle:5,1');
    Route::post('/two-factor/disable', [TwoFactorController::class, 'disable'])->middleware('throttle:5,1');
    // TCK-589 — les codes de secours exigent un step-up (`RequireRecentTwoFactor`,
    // liste `ProtectedActions::STEP_UP`) : une session volée ne contourne plus le TOTP.
    Route::get('/two-factor/recovery-codes', [TwoFactorController::class, 'recoveryCodes']);
    Route::post('/two-factor/recovery-codes/regenerate', [TwoFactorController::class, 'regenerateRecoveryCodes']);
    // TCK-589 — step-up : un TOTP frais, porté par CE jeton pendant 10 minutes.
    Route::post('/two-factor/step-up', [TwoFactorController::class, 'stepUp'])
        ->middleware('throttle:5,1')
        ->name('auth.two-factor.step-up');

    // TCK-264 — Mandatory TOTP enrollment for a freshly-coopted
    // super-admin. The spatie role is deferred until /confirm flips
    // it on, so these endpoints accept *only* users with
    // `force_2fa_at_first_login = true`.
    Route::post('/super-admin/2fa/enroll', [SuperAdminTwoFactorController::class, 'enroll'])
        ->name('auth.super-admin.2fa.enroll');
    Route::post('/super-admin/2fa/confirm', [SuperAdminTwoFactorController::class, 'confirm'])
        ->middleware('throttle:5,1')
        ->name('auth.super-admin.2fa.confirm');

    // Session management
    Route::get('/sessions', [SessionController::class, 'index']);
    Route::delete('/sessions/{tokenId}', [SessionController::class, 'destroy'])->where('tokenId', '[0-9]{1,18}');

    // P296.06 (TCK-3602, ADR-0033) — « Comptes connectés » : lier et détacher Google et Facebook, sous preuve. Les essais de
    // preuve partagent une borne (`linked-accounts`) : le mot de passe et le code ne se devinent pas d'une route à l'autre.
    Route::prefix('me/linked-accounts')->name('auth.linked-accounts.')->group(function () {
        Route::get('/', [LinkedAccountController::class, 'index'])->name('index');
        Route::post('/code', [LinkedAccountController::class, 'sendCode'])
            ->middleware('throttle:account-deletion-step-up')
            ->name('code');
        Route::whereIn('provider', OAuthProvisioningService::SUPPORTED_PROVIDERS)->group(function () {
            Route::post('/{provider}/redirect', [LinkedAccountController::class, 'redirect'])
                ->middleware('throttle:5,10,linked-accounts')
                ->name('redirect');
            Route::post('/{provider}', [LinkedAccountController::class, 'store'])
                ->middleware('throttle:auth-oauth')
                ->name('store');
            Route::delete('/{provider}', [LinkedAccountController::class, 'destroy'])
                ->middleware('throttle:5,10,linked-accounts')
                ->name('destroy');
        });
    });

    // TCK-080 — RGPD self-service account deletion (request → grace → execute).
    // Creating a request revokes ALL Sanctum tokens, so the throttle on POST
    // is generous; DELETE/GET stay on the default API throttle.
    Route::get('/me/deletion-request', [AccountDeletionController::class, 'show']);
    Route::get('/me/deletion-request/closing-agencies', [AccountDeletionController::class, 'closingAgencies']);
    Route::get('/me/deletion-request/sums-due', [AccountDeletionController::class, 'sumsDue']);
    // TCK-272 — émission du code e-mail de step-up pour les comptes sans mot
    // de passe utilisable. Déclarée AVANT `/me/deletion-request` par respect
    // de la convention du fichier (littéral d'abord) même si aucune des deux
    // n'est paramétrée. Limiteur NOMMÉ : il n'y a pas de `throttle:api`
    // global, et un envoi d'e-mail non borné est un canal d'abus.
    Route::get('/me/deletion-request/step-up', [AccountDeletionController::class, 'stepUpChannel']);
    Route::post('/me/deletion-request/step-up', [AccountDeletionController::class, 'sendStepUpCode'])
        ->middleware('throttle:account-deletion-step-up');
    Route::post('/me/deletion-request', [AccountDeletionController::class, 'store'])
        ->middleware('throttle:5,10');
    Route::delete('/me/deletion-request', [AccountDeletionController::class, 'destroy']);
});

// OAuth (public — SPA flow, state stored server-side via Cache).
// Throttled: redirect creates a 10-min cache entry per hit, and callback
// brute-forcing random state strings would otherwise be free. 60/min per
// IP mirrors Laravel's default API throttle and leaves plenty of room
// for retries while blocking cheap enumeration.
Route::prefix('auth/oauth')->middleware('throttle:auth-oauth')->group(function () {
    Route::get('/providers', OAuthProviderController::class);
    // TCK-589, vérification adverse B2 — le rappel d'un compte à 2FA rend un défi : le jeton
    // n'est émis qu'ici, contre un TOTP ou un code de secours.
    // Préfixe propre : sans lui, la clé serait la signature du visiteur, partagée avec tout
    // autre `throttle` numérique sans préfixe (TCK-634).
    Route::post('/2fa', OAuthTwoFactorController::class)
        ->middleware('throttle:10,1,oauth-2fa')
        ->name('auth.oauth.2fa');

    // Dedicated Facebook controller (TCK-081) — declared before the generic
    // `{provider}` route so Laravel matches it first. Apple was withdrawn
    // (TCK-3365): `whereIn` below keeps its addresses at 404.
    Route::get('/facebook/redirect', [FacebookOAuthController::class, 'redirect']);
    Route::get('/facebook/callback', [FacebookOAuthController::class, 'callback']);

    // Legacy / generic OAuth (TCK-060 — currently only Google). Kept as
    // the parametric fallback to preserve the original URL contract
    // while Facebook is routed to its dedicated controller.
    Route::get('/{provider}/redirect', [OAuthController::class, 'redirect'])
        ->whereIn('provider', ['google']);
    Route::get('/{provider}/callback', [OAuthController::class, 'callback'])
        ->whereIn('provider', ['google']);
});
