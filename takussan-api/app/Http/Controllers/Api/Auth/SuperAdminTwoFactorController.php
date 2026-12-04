<?php

namespace App\Http\Controllers\Api\Auth;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Auth\ConfirmSuperAdminTwoFactorRequest;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Invitation;
use App\Models\Profiles\PlatformProfile;
use App\Notifications\SuperAdminAcceptedBroadcast;
use App\Services\Auth\MetadataDuCompte;
use App\Services\Auth\SessionTokenIssuer;
use App\Services\Auth\SuperAdminBootstrapService;
use App\Services\Auth\SuperAdminCooptationService;
use App\Services\Auth\TwoFactorService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\PersonalAccessToken;

/**
 * TCK-264 — Mandatory TOTP enrollment for a freshly-coopted super-admin.
 *
 * The generic TwoFactorController (auth) covers the standard recommended
 * 2FA enrollment for any user. Super-admin cooptation has two extra
 * requirements that justify a dedicated controller:
 *
 *  1. The `PlatformProfile` super_admin level is **deferred** until the factor is
 *     confirmed — `confirm()` is the place that finally attaches it.
 *  2. Recovery codes are generated and **hashed** in storage (mirror of
 *     {@see SuperAdminBootstrapService}) so they
 *     cannot be re-emitted later, even by an attacker holding DB read
 *     access.
 *
 * The endpoints are gated by `auth:sanctum` only — the user is the
 * freshly-created invitee, who at this stage holds **no** super_admin
 * PlatformProfile yet. We probe `force_2fa_at_first_login` to authorise.
 */
class SuperAdminTwoFactorController extends Controller
{
    public function __construct(
        private readonly TwoFactorService $twoFactor,
        private readonly SuperAdminCooptationService $cooptation,
    ) {}

    /**
     * POST /api/auth/super-admin/2fa/enroll
     *
     * Generate a fresh TOTP secret + 8 plaintext recovery codes. The
     * recovery codes are surfaced in clear **once** so the user can save
     * them; they're stored hashed via bcrypt and verified one-time on
     * recovery sign-in by the standard auth layer.
     */
    public function enroll(Request $request): JsonResponse
    {
        $user = $request->user();
        $this->assertCooptedSuperAdmin($user);

        // P208.03 (TCK-2190) — une 2FA active ne se coupe que pour un enrôlement qui pourra se
        // confirmer : une cooptation acceptée, ou l'opérateur amorcé (profil plateforme actif,
        // {@see SuperAdminBootstrapService}). Sans cela, `confirm` rend `super_admin.not_pending`
        // et le compte reste sans second facteur.
        abort_code_if(
            (bool) $user->two_factor_enabled
                && ! $user->hasActivePlatformProfile()
                && $this->acceptedCooptation($user) === null,
            403,
            'super_admin.not_pending',
        );

        $secret = $this->twoFactor->generateSecret();
        $recoveryCodesPlain = $this->twoFactor->generateRecoveryCodes();
        $recoveryCodesHashed = array_map(
            static fn (string $code) => Hash::make($code),
            $recoveryCodesPlain,
        );

        $user->forceFill([
            'two_factor_secret' => $secret,
            'two_factor_recovery_codes' => json_encode($recoveryCodesHashed),
            'two_factor_enabled' => false,
        ])->save();

        return $this->json([
            'data' => [
                'secret' => $secret,
                'qr_url' => $this->twoFactor->qrCodeUrl($user, $secret),
                'qr_svg' => 'data:image/svg+xml;base64,'.base64_encode(
                    $this->twoFactor->qrCodeSvg($user, $secret),
                ),
                'recovery_codes' => $recoveryCodesPlain,
                // TCK-3040 — l'assistant nomme le niveau qu'on active (« Activation de votre accès Support »).
                'level' => $this->niveauAnnonce($user)?->value,
            ],
        ]);
    }

    /**
     * POST /api/auth/super-admin/2fa/confirm
     *
     * Confirm the TOTP setup with a fresh 6-digit code, attach the
     * super_admin `PlatformProfile`, flip
     * `force_2fa_at_first_login = false`, and broadcast the news to
     * every other super-admin.
     *
     * Idempotency note: a super-admin who has already gone through the
     * flow doesn't reach here (the assert above bounces them with 422),
     * so confirm() is by construction a single-shot transition.
     */
    public function confirm(ConfirmSuperAdminTwoFactorRequest $request): JsonResponse
    {
        // TCK-305 — l'autorisation court dans ConfirmSuperAdminTwoFactorRequest::authorize(), donc AVANT la
        // validation : un appel non autorisé ET mal formé doit rendre 403, pas 422.
        $user = $request->user();

        abort_code_unless(
            $user->two_factor_secret !== null,
            422,
            'super_admin.enroll_first',
        );

        abort_code_unless(
            $this->twoFactor->verifyCodeForUser($user, $user->two_factor_secret, $request->input('code')),
            422,
            'super_admin.code_invalid',
        );

        DB::transaction(function () use ($user): void {
            // TCK-589 — l'enrôlement solde aussi une réinitialisation par le support. P245.02
            // (TCK-2367) — sur la ligne en base : un échec de connexion écrit entre-temps reste compté.
            $user->forceFill([
                'two_factor_enabled' => true,
                'force_2fa_at_first_login' => false,
            ])->save();
            MetadataDuCompte::retirer($user, ['force_2fa_reconfigure']);

            $this->attachSuperAdminRole($user);

            // Vérification adverse B2 — le TOTP vient d'être saisi sur CE jeton : la
            // console s'ouvre sans redemander le code.
            $token = $user->currentAccessToken();
            if ($token instanceof PersonalAccessToken && $token->exists) {
                SessionTokenIssuer::markStepUp($token);
            }

            activity('User')
                ->performedOn($user)
                ->causedBy($user)
                ->withProperties(['user_id' => $user->id])
                ->event('super_admin_2fa_enrolled')
                ->log('super_admin_2fa_enrolled');

            activity('User')
                ->performedOn($user)
                ->causedBy($user)
                ->withProperties(['user_id' => $user->id])
                ->event('super_admin_role_attached')
                ->log('super_admin_role_attached');
        });

        $recipients = $this->cooptation->otherSuperAdmins($user);
        if ($recipients->isNotEmpty()) {
            Notification::send($recipients, new SuperAdminAcceptedBroadcast($user->fresh()));
        }

        return $this->json([
            'data' => [
                'enabled' => true,
                'role_attached' => true,
                'level' => $this->niveauAnnonce($user)?->value,
            ],
        ]);
    }

    /**
     * TCK-278 — Source de vérité unique : `PlatformProfile`.
     *
     * TCK-600 (ADR-0047 §4) — la cooptation est le SEUL chemin d'octroi : le profil n'est posé que
     * d'après l'invitation de cooptation ACCEPTÉE par ce compte, dont il prend le NIVEAU et
     * l'inviteur (`granted_by_id`). `force_2fa_at_first_login` seul ne prouve rien — il est aussi
     * posé par l'amorçage, et le serait par tout autre chemin demain. Un compte déjà opérateur
     * actif (amorçage Artisan) n'est pas modifié.
     */
    protected function attachSuperAdminRole($user): void
    {
        if ($user->hasActivePlatformProfile()) {
            return;
        }

        $invitation = $this->acceptedCooptation($user);
        abort_code_if($invitation === null, 403, 'super_admin.not_pending');

        $profile = PlatformProfile::query()
            ->firstOrNew(['user_id' => $user->id]);
        $profile->level = PlatformProfileLevel::tryFrom((string) ($invitation->metadata['level'] ?? ''))
            ?? PlatformProfileLevel::SuperAdmin;
        $profile->revoked_at = null;
        $profile->granted_by_id = $invitation->invited_by;
        $profile->granted_at = now();
        $profile->save();

        // TCK-1758 (P154.02) — `ResolveActiveProfile` a chargé `platformProfile` sur cette instance :
        // sans la relation posée, le compte n'était pas super-admin pour le reste de la requête.
        $user->setRelation('platformProfile', $profile);
    }

    /**
     * TCK-3040 (ADR-0142) — le niveau d'opérateur que cette activation ouvre À L'APPELANT : celui de son
     * profil plateforme actif (amorçage, ou après `confirm`), sinon celui de sa cooptation acceptée, lu comme
     * {@see attachSuperAdminRole()} le lit (`super_admin` par défaut). Sans l'un ni l'autre, `null` :
     * `confirm` n'octroierait rien (ADR-0047 § 4), l'écran n'annonce donc aucun niveau.
     */
    private function niveauAnnonce($user): ?PlatformProfileLevel
    {
        $actif = $user->activePlatformLevel();
        if ($actif !== null) {
            return $actif;
        }

        $invitation = $this->acceptedCooptation($user);

        return $invitation === null ? null
            : (PlatformProfileLevel::tryFrom((string) ($invitation->metadata['level'] ?? '')) ?? PlatformProfileLevel::SuperAdmin);
    }

    /** TCK-600 — la dernière invitation de cooptation acceptée par ce compte. */
    private function acceptedCooptation($user): ?Invitation
    {
        return Invitation::query()
            ->where('role', 'super_admin')
            ->whereNull('agency_id')
            ->where('status', InvitationStatus::Accepted->value)
            ->where('invited_user_id', $user->id)
            ->latest('accepted_at')
            ->first();
    }

    /**
     * The endpoints accept exactly one population: a freshly-coopted
     * super-admin who has NOT yet enrolled. Anyone else (random user,
     * already-confirmed super-admin) gets 403.
     */
    protected function assertCooptedSuperAdmin($user): void
    {
        abort_if($user === null, 401);
        abort_code_unless(
            (bool) $user->force_2fa_at_first_login,
            403,
            'super_admin.not_pending',
        );
    }
}
