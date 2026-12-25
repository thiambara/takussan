<?php

namespace App\Policies;

use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\Enums\Capability;
use App\Models\User;
use App\Services\Membership\MembershipCapabilityResolver;

/**
 * TCK-279 — gate de la console `/app/agency/roles` (ex-`/admin/roles`, ADR-0064).
 *
 * La policy **désigne** ses capacités : chaque méthode nomme un cas typé de
 * `Capability`, elle n'en fabrique aucun par concaténation. Une capacité
 * construite à partir d'un nom de ressource peut ne correspondre à aucun cas
 * de l'enum, et une autorisation qui interroge une capacité inexistante est
 * refusée en silence — le défaut que `BasePolicy` a payé (TCK-297).
 *
 * `super_admin` court-circuite tout via le `Gate::before` global
 * (`AppServiceProvider`), donc aucune méthode ne le teste.
 *
 * Aucune capacité `roles.view` n'existe au catalogue : les rôles se lisent par
 * qui a une raison de les ouvrir, les attribuer ou les définir
 * ({@see self::LECTURE}). Chaque geste garde sa propre capacité (P273.06,
 * TCK-3333 ; ADR-0031, amendement du 2026-12-23, § 4).
 */
class AgencyRolePolicy
{
    /** Une seule suffit pour lire les rôles de l'agence, suspendue comprise (TCK-3503, ADR-0048). */
    private const LECTURE = [
        Capability::TeamAssignRole,
        Capability::RolesCreateCustom,
        Capability::RolesEditCustom,
        Capability::RolesDeleteCustom,
    ];

    /**
     * TCK-3715 (P311.10 ; ADR-0016) — sans effet pour qui n'est que PRESTATAIRE de l'agence : il n'y a pas d'espace. Le
     * personnel et le bailleur les gardent.
     */
    private const RESERVEES_AUX_MEMBRES = [Capability::TeamAssignRole, Capability::RolesEditCustom];

    public function viewAny(User $user, Agency $agency): bool
    {
        return collect(self::LECTURE)
            ->contains(fn (Capability $capability): bool => $user->canReadAt($capability, $agency)
                && (! in_array($capability, self::RESERVEES_AUX_MEMBRES, true) || $this->estMembre($user, $agency)));
    }

    public function view(User $user, AgencyRole $role): bool
    {
        $agency = $role->agency;

        return $agency !== null && $this->viewAny($user, $agency);
    }

    public function create(User $user, Agency $agency): bool
    {
        return $user->canActAt(Capability::RolesCreateCustom, $agency);
    }

    /**
     * Un rôle système n'est **jamais** éditable, quelle que soit la capacité
     * du demandeur (spec §52). L'UI propose un clone à la place.
     */
    public function update(User $user, AgencyRole $role): bool
    {
        if ($role->is_system) {
            return false;
        }

        $agency = $role->agency;

        return $agency !== null && $user->canActAt(Capability::RolesEditCustom, $agency) && $this->estMembre($user, $agency);
    }

    public function delete(User $user, AgencyRole $role): bool
    {
        if ($role->is_system) {
            return false;
        }

        $agency = $role->agency;

        return $agency !== null && $user->canActAt(Capability::RolesDeleteCustom, $agency);
    }

    /**
     * Remplacement en bloc des capacités d'un rôle — même garde que
     * l'édition : c'est la même mutation, sur une autre table.
     */
    public function syncCapabilities(User $user, AgencyRole $role): bool
    {
        return $this->update($user, $role);
    }

    /**
     * Réaffectation d'un profil à un autre rôle. C'est un acte d'équipe, pas
     * d'édition de rôle : `team.assign_role`, dans l'espace ouvert de l'agence du profil visé
     * (TCK-3684, P317.01 ; ADR-0031, amendement du 2026-12-25, point 7). La route n'a pas de
     * `{agency}` : sans cela, le second facteur que l'agence impose se jugeait à l'espace que
     * l'appelant choisit.
     */
    public function assign(User $user, Agency $agency): bool
    {
        return BasePolicy::dansLEspaceDe($user, $agency->id)
            && $user->canActAt(Capability::TeamAssignRole, $agency);
    }

    /**
     * Lire qui porte quel rôle (`role-assignments`, et `with_role_assignments` de la liste de l'équipe) :
     * la capacité d'{@see self::assign()}, demandée en lecture (TCK-3503, ADR-0048).
     */
    public function viewAssignments(User $user, Agency $agency): bool
    {
        return $user->canReadAt(Capability::TeamAssignRole, $agency) && $this->estMembre($user, $agency);
    }

    private function estMembre(User $user, Agency $agency): bool
    {
        return $user->agitEnConsole()
            || app(MembershipCapabilityResolver::class)->isMemberAt($user, (int) $agency->getKey());
    }
}
