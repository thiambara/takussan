<?php

namespace App\Http\Controllers\Api\Permissions;

use App\Http\Controllers\Base\Controller;
use App\Http\Filters\ExactIdentifierFilter;
use App\Http\Requests\Permissions\StoreRoleDelegationRequest;
use App\Http\Resources\Permissions\RoleDelegationResource;
use App\Models\Agency;
use App\Models\RoleDelegation;
use App\Services\Permissions\RoleDelegationService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\QueryBuilder;

class RoleDelegationController extends Controller
{
    public function __construct(
        private readonly RoleDelegationService $service,
    ) {}

    public function index(Agency $agency, Request $request): JsonResponse
    {
        Gate::authorize('viewAny', [RoleDelegation::class, $agency]);

        $query = QueryBuilder::for(RoleDelegation::class)
            ->where('agency_id', $agency->id)
            // TCK-591 (ADR-0035) — les absences vivent dans la même table, mais ne sont pas des
            // délégations de rôle : cet écran ne saurait pas les nommer.
            ->whereNull('replaces_user_id')
            ->allowedFilters(
                AllowedFilter::exact('status'),
                AllowedFilter::custom('user_id', new ExactIdentifierFilter),
            )
            // P119.04 (TCK-1275) — un `sort=` non déclaré rend 400, au lieu d'être ignoré en
            // retirant l'ordre par défaut (`defaultSorts()` rend la main dès qu'il est présent).
            ->allowedSorts('created_at')
            ->defaultSort('-created_at')
            // TCK-2666 — une délégation liée nomme l'absence qu'elle couvre.
            ->with(['user', 'delegator.agentProfiles', 'delegator.agencyAdminProfiles', 'revokedBy', 'coversAbsence.replaces']);

        $paginated = $query->paginate($this->tailleDePage($request, 20));

        return $this->paginated($paginated, RoleDelegationResource::collection($paginated));
    }

    public function store(Agency $agency, StoreRoleDelegationRequest $request): JsonResponse
    {
        Gate::authorize('create', [RoleDelegation::class, $agency]);

        $delegation = $this->service->create($agency, $request->user(), $request->validatedAvecInstants());
        $delegation->load(['user', 'delegator.agentProfiles', 'delegator.agencyAdminProfiles', 'coversAbsence.replaces']);

        return $this->json([
            'data' => RoleDelegationResource::make($delegation),
        ], 201);
    }

    public function destroy(Agency $agency, RoleDelegation $delegation, Request $request): JsonResponse
    {
        abort_unless($delegation->agency_id === $agency->id, 404);

        Gate::authorize('revoke', $delegation);
        // TCK-2666 (ADR-0035, amendement du 2026-11-10) — une délégation liée ne se révoque pas seule :
        // elle renvoie à son absence, qui la porte.
        abort_code_if($delegation->covers_absence_id !== null, 422, 'role_delegation.covers_absence');

        $this->service->revoke($delegation, $request->user());
        $delegation->refresh()->load(['user', 'delegator.agentProfiles', 'delegator.agencyAdminProfiles', 'revokedBy', 'coversAbsence.replaces']);

        return $this->json([
            'data' => RoleDelegationResource::make($delegation),
        ]);
    }
}
