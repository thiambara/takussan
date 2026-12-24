<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\UpdateAgencyMemberRoleRequest;
use App\Models\Agency;
use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Services\Calendar\CalendarFeedService;
use App\Services\Membership\OctroiDeRole;
use App\Services\Membership\ProfileMaterializer;
use App\Support\AgencyKindGuard;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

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
    public function update(UpdateAgencyMemberRoleRequest $request, Agency $agency, User $user, OctroiDeRole $octroi): JsonResponse
    {
        // TCK-305 — l'autorisation court dans UpdateAgencyMemberRoleRequest::authorize(), donc AVANT la
        // validation : un appel non autorisé ET mal formé doit rendre 403, pas 422.

        // TCK-392 (revue, passe 2) — TROISIÈME geste de la même famille, trouvé
        // en cherchant celui que la passe 1 avait manqué. Mesuré : `PUT
        // /members/{user}/role` ET `PATCH /members/{user}` — la même méthode,
        // deux routes — rendaient **200** sur une agence `individual`, quand
        // `agents/invite` et `POST /members` rendaient 403.
        //
        // Cet endpoint promeut jusqu'à `agency_admin` (il matérialise un
        // `AgencyAdminProfile`), or une agence `individual` n'a **qu'un seul**
        // administrateur et pas d'équipe. C'était donc un chemin de promotion
        // ouvert là où les deux autres étaient fermés.
        //
        // *Deux passes successives ont chacune trouvé un geste de plus que la
        // précédente croyait exhaustive* — d'où l'inventaire dérivé des routes
        // réelles, et non de la mémoire, reporté dans le rapport du lot.
        //
        // TCK-449 (AC5) — la règle elle-même a quitté ce fichier : elle vivait
        // ici en quatrième exemplaire, et une cinquième copie manquante est ce
        // qui avait laissé `POST /members` ouvert. Une seule définition,
        // {@see AgencyKindGuard::canFormTeam()}.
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

        // TCK-3507 (P291.05) — affecter un rôle n'accorde que ce que l'auteur tient, et jamais à lui-même.
        $octroi->exigerPourLeRoleSysteme($request->user(), $agency, $user, $data['role']);

        // Last-admin invariant : si le target est l'unique agency_admin et
        // le nouveau rôle le lui retire, refuser. Wrap en transaction +
        // lock pour bloquer les courses concurrentes.
        DB::transaction(function () use ($user, $agency, $data) {
            $locked = User::where('id', $user->id)->lockForUpdate()->first();
            if ($data['role'] !== 'agency_admin'
                && $locked
                && $locked->hasProfileAt((int) $agency->id, AgencyAdminProfile::class)) {
                $remainingAdmins = AgencyAdminProfile::query()
                    ->where('agency_id', $agency->id)
                    ->whereNull('deleted_at')
                    ->where('user_id', '!=', $user->id)
                    // ⚠ `->get(…)->count()` et non `->count()` : PostgreSQL refuse
                    // `FOR UPDATE` sur un agrégat (« FOR UPDATE is not allowed with
                    // aggregate functions »), parce que les lignes à verrouiller y sont
                    // ambiguës. On rapatrie donc les lignes — elles sont verrouillées,
                    // ce qui est tout l'objet — et on les compte en PHP.
                    //
                    // L'invariant est préservé : ce sont EXACTEMENT les mêmes lignes qui
                    // sont verrouillées, et c'est le `delete()` plus bas qui entre en
                    // conflit avec le verrou de l'écrivain concurrent. Le compte n'a
                    // jamais eu besoin d'être calculé côté serveur.
                    //
                    // Le volume est borné par le nombre d'administrateurs d'une agence :
                    // rapatrier ces identifiants ne coûte rien.
                    ->lockForUpdate()
                    ->get(['id'])
                    ->count();
                abort_code_if($remainingAdmins === 0, 422, 'agency_member.cannot_remove_last_admin');
            }

            // Swap profile : delete concurrents, materialize target.
            match ($data['role']) {
                'agency_admin' => $this->setAgencyAdmin($user, (int) $agency->id),
                'agent' => $this->setAgent($user, (int) $agency->id),
                'owner' => $this->setOwner($user, (int) $agency->id),
            };
        });

        return $this->json([
            'data' => [
                'user_id' => $user->id,
                'agency_id' => $agency->id,
                'role' => $data['role'],
            ],
        ]);
    }

    private function setAgencyAdmin(User $user, int $agencyId): void
    {
        $user->agentProfiles()->where('agency_id', $agencyId)->delete();
        $user->ownerProfiles()->where('agency_id', $agencyId)->delete();
        ProfileMaterializer::materializeOrRestore(
            AgencyAdminProfile::class,
            ['user_id' => $user->id, 'agency_id' => $agencyId],
            ['status' => AgencyAdminProfileStatus::Active->value],
        );
    }

    private function setAgent(User $user, int $agencyId): void
    {
        $user->agencyAdminProfiles()->where('agency_id', $agencyId)->delete();
        $user->ownerProfiles()->where('agency_id', $agencyId)->delete();
        ProfileMaterializer::materializeOrRestore(
            AgentProfile::class,
            ['user_id' => $user->id, 'agency_id' => $agencyId],
            ['status' => AgentProfileStatus::Active->value],
        );
    }

    private function setOwner(User $user, int $agencyId): void
    {
        $user->agencyAdminProfiles()->where('agency_id', $agencyId)->delete();
        $user->agentProfiles()->where('agency_id', $agencyId)->delete();
        ProfileMaterializer::materializeOrRestore(
            OwnerProfile::class,
            ['user_id' => $user->id, 'agency_id' => $agencyId],
        );
        // TCK-617 — passé bailleur, il n'est plus personnel de l'agence : son lien d'agenda tombe. Jugé
        // après le profil de bailleur, qui porte une délégation encore en vigueur (`enVigueur()`).
        app(CalendarFeedService::class)->revokeUnlessStaff($user, $agencyId);
    }

    /**
     * @return list<string>
     */
}
