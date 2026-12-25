<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\UpdateAgencyMemberRoleRequest;
use App\Models\Agency;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Services\Membership\ChangementDeRole;
use App\Support\AgencyKindGuard;
use Illuminate\Http\JsonResponse;

/**
 * TCK-278 — Agency-scoped member role mutation, profile-based.
 *
 * Route: PUT /api/agencies/{agency}/members/{user}/role
 *
 * Le rôle est désormais la présence d'un profil polymorphe (cf. Règle 5
 * du models-spec). Cet endpoint enforce que le user cible est membre de
 * l'agence dans l'URL, puis swap les profils agence-scopés.
 */
class AgencyMemberRoleController extends Controller
{
    public function update(UpdateAgencyMemberRoleRequest $request, Agency $agency, User $user, ChangementDeRole $changement): JsonResponse
    {
        // TCK-305 — l'autorisation court dans UpdateAgencyMemberRoleRequest::authorize(), donc AVANT la
        // validation : un appel non autorisé ET mal formé doit rendre 403, pas 422.

        // TCK-392 — avant l'appartenance de la cible : une agence `individual` refuse le geste, membre ou non.
        AgencyKindGuard::ensureCanFormTeam($agency);

        abort_code_unless(
            // TCK-587 — APPARTENANCE de la cible, pas un droit : un membre suspendu reste membre.
            $user->hasProfileAt((int) $agency->id, AgentProfile::class)
                || $user->hasProfileAt((int) $agency->id, OwnerProfile::class)
                || $user->hasProfileAt((int) $agency->id, AgencyAdminProfile::class),
            422,
            'agency_member.not_in_agency',
        );

        // TCK-2372 (P249.01) — `role` ne vaut plus que `agency_admin`, `agent` ou `owner`
        // (UpdateAgencyMemberRoleRequest::ALLOWED_ROLES) : `super_admin` rend 422 à la validation,
        // et le refus 403 `role.super_admin_grant_forbidden` qui le gardait ici n'a plus de cas.
        $data = $request->validated();

        $changement->appliquer($request->user(), $agency, $user, $data['role']);

        return $this->json([
            'data' => [
                'user_id' => $user->id,
                'agency_id' => $agency->id,
                'role' => $data['role'],
            ],
        ]);
    }
}
