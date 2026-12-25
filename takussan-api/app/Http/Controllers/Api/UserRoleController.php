<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\UpdateUserRoleRequest;
use App\Models\Agency;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Services\Membership\ChangementDeRole;
use Illuminate\Http\JsonResponse;

/**
 * TCK-278 — Refactor : ce contrôleur ne mute plus les rôles spatie. Le
 * « rôle » d'un user est désormais la présence d'un profil polymorphe
 * dans une agence (cf. Règle 5 du models-spec). Le contrat HTTP reste
 * `PUT /api/users/{user}/role  { "role": "agent" }`.
 *
 * Sémantique du PUT :
 *   - super_admin → refusé (422) : TCK-600 (ADR-0047 §4), la cooptation est le seul
 *     chemin d'octroi d'un PlatformProfile.
 *   - agency_admin / agent / owner → dans l'agence du user, supprime les
 *     profils agence-scopés concurrents et matérialise le profil cible.
 *   - tenant / customer / service_provider → refusés (422) : TCK-2372 (P249.01). Le PUT ne
 *     crée pas de profil pour eux et rendait 200 sans rien changer ; ils s'obtiennent par leurs
 *     flux dédiés (invitation, réservation, bail).
 *
 * Rules :
 *   - Only `agency_admin` (within the target user's agency) may change roles.
 */
class UserRoleController extends Controller
{
    public function update(UpdateUserRoleRequest $request, User $user, ChangementDeRole $changement): JsonResponse
    {
        // TCK-305 — l'autorisation court dans UpdateUserRoleRequest::authorize(), donc AVANT la
        // validation : un appel non autorisé ET mal formé doit rendre 403, pas 422.
        $actor = $request->user();
        $targetAgencyId = $request->activeProfile()?->agency_id ?? $actor->agency_id;

        $data = $request->validated();

        // Agency admins can only manage users within their own agency. The
        // actor's scope is driven by the active profile; the target must
        // hold a profile in that same agency.
        if ($targetAgencyId === null
            // TCK-587 — APPARTENANCE de la cible, sans filtre de statut.
            || (! $user->hasProfileAt((int) $targetAgencyId, AgentProfile::class)
                && ! $user->hasProfileAt((int) $targetAgencyId, OwnerProfile::class)
                && ! $user->hasProfileAt((int) $targetAgencyId, AgencyAdminProfile::class))
        ) {
            abort_code(403, 'user.not_in_active_agency');
        }

        $changement->appliquer($actor, Agency::query()->findOrFail($targetAgencyId), $user, $data['role']);

        return $this->json([
            'data' => [
                'id' => $user->id,
                'role' => $data['role'],
                // TCK-278 — `roles` est dérivé des profils polymorphes
                // (cf. Règle 5) ; expose-le pour rétro-compat des clients
                // qui utilisaient la sortie spatie.
                // TCK-2004 (P176.04 ; ADR-0005, amendement du 2026-10-23, point 4) — rapporté à
                // l'agence où le rôle vient d'être posé, qui tient lieu d'agence de la route : rien
                // de ce que la cible tient dans une autre agence.
                'roles' => $user->fresh()->memberProfileTypesAt((int) $targetAgencyId)->all(),
                'role_statuses' => (object) $user->fresh()->profileStatusesAt((int) $targetAgencyId),
            ],
        ]);
    }
}
