<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\UpdateAgentCommissionRateRequest;
use App\Http\Resources\AgentProfileResource;
use App\Models\Profiles\AgentProfile;
use App\Services\Invitation\AgentInvitationService;
use App\Services\Membership\TeamMemberSuspensionService;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-258 — endpoints for managing existing agent profiles:
 *
 *  - `PATCH /api/profiles/{agent_profile}/suspend` — suspends the member in
 *    the agency (or reactivates when body sends `{active: true}`), like `team/{user}/suspend`.
 *  - `DELETE /api/profiles/{agent_profile}` — soft delete; the
 *    historique reste consultable.
 *  - `PATCH /api/profiles/{agent_profile}/commission-rate` — le taux de commission de l'agent
 *    (TCK-2364, P241.02), sous `team.assign_role`.
 *
 * Authorization is policy-driven (via {@see AgentProfilePolicy}): `team.suspend` to suspend, `team.remove`
 * to remove, in the profile's agency — the rules of `agencies/{agency}/…` (TCK-3476).
 */
class AgentProfileController extends Controller
{
    public function __construct(
        private readonly AgentInvitationService $service,
        private readonly TeamMemberSuspensionService $suspension,
    ) {}

    /**
     * TCK-3214 (P262.09) — le geste de `team/{user}/suspend`, par le même service : jetons coupés, et mêmes refus pour
     * soi-même et pour l'administrateur principal. Un profil sans compte (invitation en attente) n'a ni l'un ni l'autre.
     */
    public function suspend(Request $request, AgentProfile $agentProfile): JsonResponse
    {
        $user = $request->user();
        abort_if($user === null, 401);

        if (! $user->can('suspend', $agentProfile)) {
            throw new AuthorizationException(__('team.errors.forbidden'));
        }

        $active = (bool) $request->input('active', false);
        if ($agentProfile->user !== null && $agentProfile->agency !== null) {
            $active
                ? $this->suspension->reactivate($agentProfile->agency, $agentProfile->user, $user)
                : $this->suspension->suspend($agentProfile->agency, $agentProfile->user, $user);
            $profile = $agentProfile->fresh();
        } else {
            $profile = $this->service->suspend($agentProfile, $user, $active);
        }

        // TCK-1500 (P94.04) — `hire_date` et `active_until` sont castés `date` : `Y-m-d` (ADR-0018).
        // TCK-2045 (P61.04) — par la ressource : `toArray()` rendait `metadata` entier, KYC compris.
        return $this->json(['data' => (new AgentProfileResource($profile))->resolve($request)]);
    }

    /**
     * TCK-2364 (P241.02) — le taux de commission de l'agent, posé sur sa fiche de membre. L'autorisation
     * et la validation courent dans {@see UpdateAgentCommissionRateRequest}.
     */
    public function updateCommissionRate(UpdateAgentCommissionRateRequest $request, AgentProfile $agentProfile): JsonResponse
    {
        $agentProfile->update(['commission_rate' => $request->validated('commission_rate')]);

        return $this->json(['data' => (new AgentProfileResource($agentProfile->refresh()))->resolve($request)]);
    }

    public function destroy(Request $request, AgentProfile $agentProfile): JsonResponse
    {
        $user = $request->user();
        abort_if($user === null, 401);

        if (! $user->can('delete', $agentProfile)) {
            throw new AuthorizationException(__('team.errors.forbidden'));
        }

        $this->service->remove($agentProfile, $user, $request->boolean('leave_unassigned'));

        return $this->json(null, 204);
    }
}
