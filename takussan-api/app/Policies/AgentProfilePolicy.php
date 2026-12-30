<?php

namespace App\Policies;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Profiles\AgentProfile;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Providers\AppServiceProvider;
use App\Support\AgencyKindGuard;

/**
 * TCK-258 — gates the team-management surface (page `/app/team`).
 *
 * super_admin bypasses every method via the global `Gate::before` hook
 * registered in {@see AppServiceProvider}.
 *
 * Other agency-side actors must:
 *  - belong to a `standard` agency (TCK-248); `individual` agencies
 *    don't manage a team.
 *  - hold an `AgencyAdminProfile` actif sur l'agence, OU bénéficier d'une
 *    `RoleDelegation` active pour le rôle `agency_admin` sur cette agence
 *    (TCK-108) — sauf pour suspendre et retirer, qui ont chacun leur capacité (TCK-3476).
 */
class AgentProfilePolicy
{
    public function viewAny(User $user, ?Agency $agency = null): bool
    {
        if ($agency !== null) {
            return AgencyKindGuard::canFormTeam($agency)
                && ($user->isAgencyAdminAt((int) $agency->id) || $this->canManageTeamIn($user, $agency));
        }

        $agencyId = $user->agency_id;
        if ($agencyId === null) {
            return false;
        }

        return $user->isAgencyAdminAt((int) $agencyId) || $user->isAgentAt((int) $agencyId);
    }

    /**
     * `invite` is intentionally agency-scoped (the controller passes the
     * Agency in via `$user->can('invite', [AgentProfile::class, $agency])`).
     */
    public function invite(User $user, Agency $agency): bool
    {
        return $this->canManageTeamIn($user, $agency);
    }

    /**
     * TCK-3476 (P290.03) — la règle de `agencies/{a}/team/{u}/suspend` ({@see AgencyPolicy::suspendMember()}), dans une
     * agence qui a une équipe. Elle jugeait `team.invite` : un agent qui n'a que le droit d'inviter suspendait.
     */
    public function suspend(User $user, AgentProfile $profile): bool
    {
        return $this->gesteDEquipe($user, 'suspendMember', $profile->agency);
    }

    /** TCK-3476 (P290.03) — la règle de `agencies/{a}/members/{u}` : {@see AgencyPolicy::removeMember()}. */
    public function delete(User $user, AgentProfile $profile): bool
    {
        return $this->gesteDEquipe($user, 'removeMember', $profile->agency);
    }

    private function gesteDEquipe(User $user, string $ability, ?Agency $agency): bool
    {
        return $agency !== null
            && AgencyKindGuard::canFormTeam($agency)
            && $user->can($ability, $agency);
    }

    /**
     * TCK-2364 (P241.02 ; ADR-0049 « Ventilation » § 2, amendement du 2026-10-25) — fixer le taux de
     * commission d'un agent, sur sa fiche de membre : `team.assign_role` dans l'agence du profil, la
     * capacité qui garde déjà le rôle de la même fiche ({@see AgencyRolePolicy::assign()}). Le taux
     * est la part du négociateur au grand livre : l'agent ne fixe pas le sien.
     */
    public function setCommissionRate(User $user, AgentProfile $profile): bool
    {
        $agency = $profile->agency;

        // TCK-3327 (P273.05) — depuis l'espace de cette agence.
        return $agency !== null
            && BasePolicy::dansLEspaceDe($user, $agency->getKey())
            && $user->canActAt(Capability::TeamAssignRole, $agency);
    }

    protected function canManageTeamIn(User $user, Agency $agency): bool
    {
        // TCK-449 (AC5) — même définition que l'invitation et le rattachement,
        // lue au même endroit. La policy rend un booléen là où les services
        // lèvent un 403 : c'est la FORME qui diffère, pas la règle.
        if (! AgencyKindGuard::canFormTeam($agency)) {
            return false;
        }

        // TCK-4090 (P116.03) — LA règle des invitations, celle qui les liste, les relance et les retire ({@see InvitationPolicy::invitesAt()}) :
        // `team.invite`, admin compris. Un admin dont le rôle la retire invitait encore, sans pouvoir retirer son invitation.
        return app(InvitationPolicy::class)->invitesAt($user, (int) $agency->id, $agency);
    }
}
