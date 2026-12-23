<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Controllers\Public\InvitationAcceptController;
use App\Http\Requests\Invitation\PurgeExpiredInvitationsRequest;
use App\Http\Resources\InvitationResource;
use App\Models\Invitation;
use App\Models\User;
use App\Services\Invitation\AgentInvitationService;
use App\Services\Invitation\ExpiredInvitationPurge;
use App\Services\Invitation\InvitationService;
use App\Services\Membership\MembershipCapabilityResolver;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-249 — admin/agency-side invitation management.
 *
 * P208.01 (TCK-2190) — no generic creation: an invitation is issued by the
 * per-role routes (`agencies/{agency}/owners|agents|service-providers/invite`)
 * or by the super-admin cooptation (`admin/super-admins/invite`), each of which
 * creates or checks the targeted profile itself. The generic `store` let the
 * client pick `invitable_id` and `role` freely.
 *
 * The public accept route lives in {@see InvitationAcceptController}
 * because it must NOT require `auth:sanctum`.
 */
class InvitationController extends Controller
{
    public function __construct(private readonly InvitationService $service) {}

    /**
     * GET /api/invitations
     *
     * Visibility:
     *  - `team.invite` in the active agency (admin included, TCK-1748):
     *    every invitation in their agency.
     *  - everyone else: only invitations they emitted (so per-role wizards
     *    can show "your pending invites").
     */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();
        abort_if($user === null, 401);

        $base = $this->visibleScope($user);
        $paginator = Invitation::buildQuery($base, $request)
            ->defaultSort('-created_at')
            ->paginate($this->tailleDePage($request, 20));

        return $this->paginated($paginator, InvitationResource::collection($paginator)->toArray($request));
    }

    /**
     * GET /api/invitations/{invitation}
     */
    public function show(Request $request, Invitation $invitation): JsonResponse
    {
        $user = $request->user();
        abort_if($user === null, 401);

        if (! $user->can('view', $invitation)) {
            throw new AuthorizationException(__('invitations.errors.cannot_view'));
        }

        return $this->json([
            'data' => InvitationResource::make($invitation)->resolve($request),
        ]);
    }

    /**
     * POST /api/invitations/{invitation}/revoke
     */
    public function revoke(Request $request, Invitation $invitation): JsonResponse
    {
        $user = $request->user();
        abort_if($user === null, 401);

        if (! $user->can('revoke', $invitation)) {
            throw new AuthorizationException(__('invitations.errors.cannot_revoke'));
        }

        $invitation = $this->service->revoke($invitation, $user);

        return $this->json([
            'data' => InvitationResource::make($invitation)->resolve($request),
        ]);
    }

    /**
     * POST /api/invitations/{invitation}/resend
     */
    public function resend(Request $request, Invitation $invitation): JsonResponse
    {
        $user = $request->user();
        abort_if($user === null, 401);

        if (! $user->can('resend', $invitation)) {
            throw new AuthorizationException(__('invitations.errors.cannot_resend'));
        }

        $invitation = $this->service->resend($invitation, $user);

        return $this->json([
            'data' => InvitationResource::make($invitation)->resolve($request),
        ]);
    }

    /**
     * POST /api/invitations/{invitation}/share-link
     *
     * TCK-2927 (ADR-0123 § 2) — un lien neuf pour une invitation d'équipe que l'invitant partage
     * lui-même (WhatsApp) : jeton renouvelé, rien n'est envoyé. Même règle d'accès que la relance ;
     * step-up 2FA et limiteur `invitations-send` comme elle. `share_url` ne sort que d'ici et de la
     * création, jamais de `InvitationResource` ; `no-store`. Un `POST` : refusé sous impersonation.
     */
    public function shareLink(Request $request, Invitation $invitation, AgentInvitationService $agents): JsonResponse
    {
        $user = $request->user();
        abort_if($user === null, 401);

        if (! $user->can('resend', $invitation)) {
            throw new AuthorizationException(__('team.invite.errors.permission_denied'));
        }

        $invitation = $agents->renewShareLink($invitation, $user);

        return $this->json([
            'data' => [
                ...InvitationResource::make($invitation)->resolve($request),
                'share_url' => InvitationService::shareUrl($invitation->token),
            ],
        ], 200, ['Cache-Control' => 'no-store, private']);
    }

    /**
     * DELETE /api/invitations/expired?filter[role]=agent,agency_admin
     *
     * TCK-2665 — l'admin range ses invitations : les expirées de son agence, des rôles nommés, sont
     * supprimées (`ExpiredInvitationPurge`). Double authentification exigée, comme renvoyer et
     * révoquer (`ProtectedActions::AGENCY_TWO_FACTOR`).
     */
    public function purgeExpired(PurgeExpiredInvitationsRequest $request, ExpiredInvitationPurge $purge): JsonResponse
    {
        $agency = $request->agency();
        abort_if($agency === null, 403);
        $this->authorize('purgeExpired', [Invitation::class, $agency]);

        return $this->json(['deleted' => $purge->purge($agency, $request->roles(), $request->user())]);
    }

    /**
     * Build the base query that respects per-role visibility. Kept as a
     * Builder so spatie's QueryBuilder can pile its filters/sorts/includes
     * on top.
     */
    protected function visibleScope(User $user): Builder
    {
        // TCK-1748 (P116.03) — la portée suit la règle de la policy : `team.invite`, admin compris.
        if ($user->can('viewAny', Invitation::class)) {
            // TCK-3207 (P257.10) — et celles qu'il a émises hors agence, que sa fiche lui ouvre.
            return Invitation::query()->where(fn (Builder $q) => $q->where('agency_id', $user->staffAgencyId())
                ->orWhere(fn (Builder $m) => $m->whereNull('agency_id')->where('invited_by', $user->id)));
        }

        // P233.02 (TCK-2243) — l'émetteur encore membre de l'agence de l'invitation : la forme SQL de
        // la branche émetteur d'`InvitationPolicy::view` depuis TCK-2194 (ADR-0031, B.2).
        $memberAgencyIds = app(MembershipCapabilityResolver::class)->memberAgencyIds($user);

        return Invitation::query()->where('invited_by', $user->id)
            ->where(fn (Builder $m) => $m->whereNull('agency_id')->orWhereIn('agency_id', $memberAgencyIds));
    }
}
