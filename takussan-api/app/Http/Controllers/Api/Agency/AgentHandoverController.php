<?php

namespace App\Http\Controllers\Api\Agency;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Agency\StoreAgentHandoverRequest;
use App\Models\Agency;
use App\Models\User;
use App\Services\Agency\AgentHandoverService;
use App\Services\Agency\AgentPortfolio;
use App\Services\Agency\TracesDuPartant;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * TCK-591 §8 — le portefeuille d'un membre qui part, et sa passation. Autorisés par `team.remove`
 * dans l'agence de la route : c'est le geste qui précède le retrait.
 */
class AgentHandoverController extends Controller
{
    public function __construct(
        private readonly AgentHandoverService $handover,
        private readonly TracesDuPartant $traces,
    ) {}

    public function show(Request $request, Agency $agency, User $user): JsonResponse
    {
        $this->authorize('removeMember', $agency);
        $this->refuseNonStaff($agency, $user);

        return $this->json(['data' => [
            'user_id' => $user->id,
            'portfolio' => $this->handover->inventory($agency, $user),
            'transferable' => AgentPortfolio::TRANSFERABLE,
            // Comptées, non transmises : aucune depuis TCK-603 ; la clé reste pour l'assistant.
            'pending' => AgentPortfolio::PENDING,
            // P275.06, P275.07 (TCK-3339, TCK-3341) — à part du portefeuille : ni transmis, ni exigé pour retirer.
            'traces' => $this->traces->inventaire($agency, $user, $request->user()),
        ]]);
    }

    public function store(StoreAgentHandoverRequest $request, Agency $agency, User $user): JsonResponse
    {
        $this->refuseNonStaff($agency, $user);

        [$result, $bilan] = DB::transaction(fn () => [
            $this->handover->transfer(
                $agency,
                $user,
                $request->successorsByCategory(),
                $request->user(),
                removeAfter: $request->boolean('remove_after'),
                leaveUnassigned: $request->boolean('leave_unassigned'),
            ),
            $this->traces->solder($agency, $user, $request->user(), $request->validated('open_invitations'), (bool) $request->validated('revoke_share_links')),
        ]);

        return $this->json(['data' => [
            'user_id' => $user->id,
            'moved' => array_map('count', $result['moved']),
            'unassigned' => array_map('count', $result['unassigned']),
            // TCK-1333 (P121.04) — ce que le partant garde, compté à part de ce qui n'est à personne.
            'left_to_member' => array_map('count', $result['left_to_member']),
            // TCK-616 AC6 — les baux des biens saisis transmis : brouillons passés au repreneur
            // (comptés), autres statuts LISTÉS, jamais réécrits — à reprendre par une personne.
            'leases' => [
                'moved' => count($result['leases']['moved']),
                'to_review' => $result['leases']['to_review'],
            ],
            'removed' => $result['removed_profiles'] !== null,
            'traces' => $bilan,
            'portfolio' => $this->handover->inventory($agency, $user),
        ]]);
    }

    /**
     * TCK-591 (verif-591 M2) — on ne fait la passation que d'un membre de l'ÉQUIPE : un profil agent
     * ou admin d'agence dans l'agence, de tout statut (un agent suspendu se passe aussi). Même test
     * que le retrait (`AgencyMemberRemovalService`). La passation d'un bailleur transmettait sa
     * co-propriété à un agent.
     *
     * TCK-1715 (P153.07) — un profil supprimé en douceur compte (`withTrashed()`) : l'ANCIEN membre
     * de l'équipe, retiré en `leave_unassigned`, s'inventorie et se passe encore, pour que l'agence
     * reprenne ce qu'elle a assumé. Le bailleur reste refusé : seuls les profils agent et admin
     * comptent.
     */
    private function refuseNonStaff(Agency $agency, User $user): void
    {
        $agencyId = (int) $agency->id;
        if ($user->agentProfiles()->withTrashed()->where('agency_id', $agencyId)->exists()
            || $user->agencyAdminProfiles()->withTrashed()->where('agency_id', $agencyId)->exists()) {
            return;
        }

        abort_code(422, 'agent_handover.member_not_staff');
    }
}
