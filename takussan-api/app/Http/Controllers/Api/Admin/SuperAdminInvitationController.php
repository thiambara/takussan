<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Admin\ChangePlatformOperatorLevelRequest;
use App\Http\Requests\Admin\InviteSuperAdminRequest;
use App\Http\Requests\Admin\RevokePlatformOperatorRequest;
use App\Http\Resources\InvitationResource;
use App\Models\Enums\InvitationStatus;
use App\Models\Enums\PlatformPayoutStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Invitation;
use App\Models\PlatformPayout;
use App\Models\User;
use App\Services\Auth\SuperAdminCooptationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-264 — Super-admin cooptation surface.
 *
 * Mounted under `/api/admin/super-admins` behind `auth:sanctum` +
 * `super-admin` middleware. Lists active super-admins + pending
 * invitations, and exposes the `invite` endpoint that fans out to
 * {@see SuperAdminCooptationService}.
 */
class SuperAdminInvitationController extends Controller
{
    public function __construct(private readonly SuperAdminCooptationService $cooptation) {}

    /**
     * GET /api/admin/super-admins
     *
     * Returns two parallel collections:
     *  - `super_admins`: every user holding the global super_admin role
     *    plus their `force_2fa_at_first_login` flag (so the UI can
     *    surface "active" vs "awaiting 2FA" states).
     *  - `pending_invitations`: every invitation with role=super_admin
     *    still in `sent` or `expired` status (TCK-367).
     */
    public function index(Request $request): JsonResponse
    {
        // TCK-600 — tous les opérateurs actifs, avec leur niveau (ADR-0047).
        $operators = $this->cooptation->operators();
        // TCK-3455 (P293.08) — le départ ou la baisse de niveau qui laisse l'appelant seul super-admin : la
        // confirmation l'annonce, avec les reversements de la plateforme que lui seul ne pourra approuver.
        $soleAfter = $this->cooptation->departuresLeavingAlone($request->user(), $operators);
        $soleSuperAdmin = $soleAfter === [] ? null : [
            'payouts_to_approve' => PlatformPayout::query()->where('status', PlatformPayoutStatus::Pending->value)->count(),
        ];
        $admins = $operators
            ->map(fn ($user) => [
                'id' => $user->id,
                'level' => $user->platformProfile?->level?->value,
                // TCK-3081 — depuis quand, coopté par qui, et la ligne de l'appelant (qui ne change pas son niveau).
                'granted_at' => $this->instant($user->platformProfile?->granted_at),
                'granted_by' => ($coopteur = $user->platformProfile?->grantedBy) === null ? null : [
                    'id' => $coopteur->id,
                    'name' => $coopteur->full_name,
                ],
                'leaves_you_sole_super_admin' => in_array((int) $user->id, $soleAfter, true) ? $soleSuperAdmin : null,
                'is_self' => (int) $user->id === (int) $request->user()->id,
                'first_name' => $user->first_name,
                'last_name' => $user->last_name,
                'email' => $user->email,
                'status' => $user->status?->value,
                'two_factor_enabled' => (bool) $user->two_factor_enabled,
                'force_2fa_at_first_login' => (bool) $user->force_2fa_at_first_login,
                'last_login_at' => $this->instant($user->last_login_at),
                'created_at' => $this->instant($user->created_at),
            ])
            ->values()
            ->all();

        // TCK-367 — les `expired` rejoignent la liste : une invitation
        // morte doit se VOIR (et se relancer), pas disparaître de l'écran
        // en laissant croire qu'elle n'a jamais existé. Le champ
        // `is_expired` de la ressource distingue les deux états, y compris
        // pour une ligne encore `sent` que le cron horaire n'a pas encore
        // marquée.
        $pending = Invitation::query()
            ->where('role', 'super_admin')
            ->whereIn('status', [
                InvitationStatus::Sent->value,
                InvitationStatus::Expired->value,
            ])
            ->orderByDesc('created_at')
            ->orderByDesc('id') // TCK-1292 — départage les invitations de même seconde
            ->get();

        return $this->json([
            'data' => [
                'super_admins' => $admins,
                'pending_invitations' => InvitationResource::collection($pending)->toArray($request),
            ],
        ]);
    }

    /**
     * POST /api/admin/super-admins/invite
     */
    public function store(InviteSuperAdminRequest $request): JsonResponse
    {
        $invitation = $this->cooptation->invite(
            inviter: $request->user(),
            data: $request->validated(),
        );

        return $this->json(
            ['data' => InvitationResource::make($invitation)->resolve($request)],
            201,
        );
    }

    /**
     * POST /api/admin/super-admins/{user}/revoke
     *
     * TCK-600 (ADR-0047 §5) — retirer un opérateur actif. 422 sur soi-même et sur le dernier
     * `super_admin` actif ; 404 si le compte n'est pas un opérateur actif.
     */
    public function revokeOperator(RevokePlatformOperatorRequest $request, User $user): JsonResponse
    {
        $profile = $this->cooptation->revokeOperator($request->user(), $user, (string) $request->validated('reason'));

        return $this->json([
            'data' => [
                'user_id' => $user->id,
                'level' => $profile->level->value,
                'revoked_at' => $this->instant($profile->revoked_at),
            ],
        ]);
    }

    /**
     * POST /api/admin/super-admins/{user}/level
     *
     * TCK-3081 (ADR-0047, amendement du 2026-12-03) — changer le niveau d'un opérateur actif, en place.
     */
    public function changeLevel(ChangePlatformOperatorLevelRequest $request, User $user): JsonResponse
    {
        $profile = $this->cooptation->changeLevel(
            $request->user(),
            $user,
            PlatformProfileLevel::from((string) $request->validated('level')),
            (string) $request->validated('reason'),
        );

        return $this->json([
            'data' => [
                'user_id' => $user->id,
                'level' => $profile->level->value,
                'granted_at' => $this->instant($profile->granted_at),
            ],
        ]);
    }

    /**
     * POST /api/admin/super-admins/invitations/{invitation}/resend
     *
     * TCK-367 — relance. Réémet l'invitation EXISTANTE : nouveau token,
     * expiration repoussée, aucune seconde ligne en base.
     */
    public function resend(Request $request, Invitation $invitation): JsonResponse
    {
        $invitation = $this->cooptation->resendInvitation($request->user(), $invitation);

        return $this->json([
            'data' => InvitationResource::make($invitation)->resolve($request),
        ]);
    }

    /**
     * POST /api/admin/super-admins/invitations/{invitation}/revoke
     *
     * TCK-367 — annulation. Idempotente (revoke d'une ligne déjà révoquée
     * est un no-op côté service), 422 sur une invitation déjà acceptée.
     */
    public function revoke(Request $request, Invitation $invitation): JsonResponse
    {
        $invitation = $this->cooptation->revokeInvitation($request->user(), $invitation);

        return $this->json([
            'data' => InvitationResource::make($invitation)->resolve($request),
        ]);
    }
}
