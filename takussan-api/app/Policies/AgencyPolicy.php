<?php

namespace App\Policies;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Providers\AppServiceProvider;
use App\Rules\PersonnelDeLAgence;
use App\Services\Profiles\ActiveProfileResolver;
use App\Support\Security\DroitsSousSuspension;

/**
 * TCK-290 — « Qui administre cette agence ». UNE définition, ici.
 *
 * L'expression était écrite deux fois dans `AgencyController` (`update()` et
 * `authorizeAdmin()`) et nulle part ailleurs — `Gate::getPolicyFor(Agency)`
 * rendait `null`. `MediaController::authorizeAttach` retombait donc sur sa
 * branche « propriétaire seulement », qu'une `Agency` ne peut pas satisfaire
 * (pas de colonne `user_id`, mais `primary_admin_id`) : l'upload du logo
 * rendait 403 pour TOUT LE MONDE, super-admin compris — cette branche ne
 * consulte jamais la Gate, donc n'atteint pas le bypass `Gate::before`
 * enregistré dans {@see AppServiceProvider}.
 *
 * ⚠ N'étend délibérément PAS `BasePolicy` : ses abilities sont
 * `{resource}.view|create|update|delete`, or `agencies.update` n'est aucun cas
 * de `Capability` (l'enum ne connaît que `agency.update`, au singulier).
 *
 * ⚠ N'est délibérément PAS écrite avec `canActAt(Capability::AgencyUpdate, …)`,
 * malgré les apparences de « la bonne façon TCK-278 » :
 * `MembershipCapabilityResolver` n'exige pas que le profil ACTIF soit sur
 * l'agence visée et ignore `primary_admin_id`. La remplacer par la capacité
 * autoriserait un admin de Y agissant sous son profil X à modifier Y (contrat
 * strict TCK-146), et retirerait l'accès au compte fondateur qui n'a pas de
 * profil matérialisé. Les deux dérives sont pinnées dans
 * `tests/Feature/Media/AgencyLogoUploadTest.php`.
 */
class AgencyPolicy
{
    /**
     * Règle partagée avec `AgencyController::update()` et
     * `AgencyController::authorizeAdmin()`, qui délèguent tous deux ici.
     *
     * Le super-admin passe par `Gate::before` — inutile de le retester.
     * `$user->activeProfile()` est l'équivalent policy de
     * `request()->activeProfile()` : même source, filtrée sur l'appartenance
     * du profil, et `null` hors contexte HTTP.
     */
    public function update(User $user, Agency $agency): bool
    {
        if ($user->agitEnConsole()) {
            return true;
        }

        if ($agency->primary_admin_id === $user->id) {
            return true;
        }

        return $user->activeProfile()?->agency_id === $agency->id
            && $user->isAgencyAdminAt((int) $agency->id);
    }

    /**
     * TCK-2024 (P116.02, décision du porteur) — CONFIGURER l'agence : sa fiche (`PATCH`), son logo,
     * ses réglages, ses intégrations et la carte de mise en service. `update()` (qui administre
     * l'agence, sous son profil actif) ET la capacité `agency.update` à cette agence, comme
     * {@see AgencyIndicatorPolicy} : un rôle personnalisé peut la retirer à un admin. L'admin
     * principal ne s'en enferme pas dehors. `listMembers` reste sur `update()`.
     */
    public function configure(User $user, Agency $agency): bool
    {
        if ($user->agitEnConsole() || $agency->primary_admin_id === $user->id) {
            return true;
        }

        return $this->update($user, $agency)
            && $user->canActAt(Capability::AgencyUpdate, $agency);
    }

    /**
     * TCK-3867 — ce que l'écran lit avant de proposer de régler la commission de l'agence : {@see self::configure()},
     * fermée sous une suspension comme l'écriture elle-même.
     */
    public static function regleLaCommission(?User $user, ?Agency $agency): bool
    {
        return $user !== null && $agency !== null
            && app(DroitsSousSuspension::class)->renduDansLAgence($agency->id, $user->can('configure', $agency));
    }

    /**
     * TCK-2920 (ADR-0111 § 1) — LIRE les réglages de bail de l'agence (`GET /api/settings/lease`) :
     * le personnel ACTIF de l'agence, sous un profil actif de cette agence (admin ou agent, compte
     * joignable — {@see PersonnelDeLAgence::personnelActifDe()}, ADR-0031 § 1), et qui configure
     * l'agence. Aucune capacité nouvelle. Jamais le bailleur, le prestataire, le locataire, un profil
     * non actif ni le personnel d'une autre agence. L'écriture reste à {@see self::configure()}.
     */
    public function viewLeaseSettings(User $user, Agency $agency): bool
    {
        return PersonnelDeLAgence::personnelActifDe($user, $agency->id)
            || $this->configure($user, $agency);
    }

    /**
     * TCK-2024 (P116.02) — le logo, seule collection de l'agence : lu par
     * `MediaController::authorizeAttach`, qui préfère `attachMedia` à `update` quand la policy
     * l'expose.
     */
    public function attachMedia(User $user, Agency $agency): bool
    {
        return $this->configure($user, $agency);
    }

    /**
     * TCK-594 (ADR-0039 §4) — le seuil des quatre yeux se règle par qui administre l'agence ET
     * détient `payouts.approve` à cette agence : celui qui approuve décide quand on approuve. Le
     * remettre à `null` est le même geste — désactiver le contrôle n'est pas moins sensible.
     */
    public function updatePayoutThreshold(User $user, Agency $agency): bool
    {
        return $this->update($user, $agency)
            && $user->canActAt(Capability::PayoutsApprove, $agency);
    }

    /**
     * TCK-594 (ADR-0039 §7) — ce que la plateforme reverse à l'agence se lit avec
     * `agency.update_billing` À CETTE AGENCE : le relevé de facturation n'est ni au bailleur ni à
     * l'agent. L'admin d'une agence `individual` (l'hôte) la détient comme celui d'une `standard`.
     */
    public function viewPlatformPayouts(User $user, Agency $agency): bool
    {
        return $user->canActAt(Capability::AgencyUpdateBilling, $agency);
    }

    /**
     * TCK-595 (ADR-0049 §4) — les chiffres CONSOLIDÉS de l'agence (tableau de bord d'agence,
     * statistiques, performance d'équipe, balance âgée, vue agent `scope=agency`) : `reports.view_agency`
     * à cette agence, dont l'appelant est PERSONNEL sous son profil actif (ADR-0031 § 2, TCK-3709) : un bailleur
     * dont le rôle porte la capacité y lisait les locataires et les impayés des autres bailleurs.
     *
     * Ni `isAgentAt` (un agent lisait le chiffre d'affaires, les impayés et les commissions de toute
     * l'agence par appel direct), ni `primary_admin_id` seul (l'admin principal porte la capacité par
     * son rôle), ni `reports.view_global`, réservée à la plateforme et qu'aucun rôle d'agence ne
     * peut porter. Le super-admin passe par `Gate::before`. Demandée en lecture : une agence suspendue
     * lit encore ses chiffres (TCK-3503, ADR-0048).
     */
    public function viewReports(User $user, Agency $agency): bool
    {
        $profil = $user->activeProfile();
        if ($profil === null || (int) $profil->agency_id !== (int) $agency->id) {
            return false;
        }

        // Un profil actif d'agent ou d'admin fait déjà le personnel : la requête de `staffAgencyId()` ne sert
        // qu'au bailleur, qui peut l'être par un second profil ou une délégation (plafond de DashboardQueryBudgetTest).
        $personnel = ($profil instanceof AgentProfile || $profil instanceof AgencyAdminProfile)
            && ActiveProfileResolver::isActiveProfile($profil);

        return ($personnel || $user->staffAgencyId() === (int) $agency->id)
            && $user->canReadAt(Capability::ReportsViewAgency, $agency);
    }

    /**
     * TCK-3188 (P258.01) — lire les paiements de CETTE agence (`filter[agency_id]` de l'historique et de
     * l'export du registre) : son personnel, sous un profil actif de cette agence (ADR-0031 § 1) — la
     * règle qui ouvre déjà ces lignes sans le filtre. Aucune capacité nouvelle.
     */
    public function viewPayments(User $user, Agency $agency): bool
    {
        return $user->staffAgencyId() === (int) $agency->id;
    }

    /**
     * TCK-591 §8 — retirer un membre de l'équipe : la capacité `team.remove` DANS l'agence de la
     * route, sous le profil actif de cette agence (contrat strict TCK-146, cf. le docblock de la
     * classe), plus le court-circuit de l'administrateur principal, qui ne peut pas s'enfermer
     * dehors par l'édition d'un rôle. Elle remplace `update` : un admin dont le rôle retire
     * `team.remove` ne retire plus, un agent dont le rôle l'accorde retire.
     */
    public function removeMember(User $user, Agency $agency): bool
    {
        if ($user->agitEnConsole() || $agency->primary_admin_id === $user->id) {
            return true;
        }

        return $user->activeProfile()?->agency_id === $agency->id
            && $user->canActAt(Capability::TeamRemove, $agency);
    }

    /**
     * TCK-3476 (P290.03 ; ADR-0031, amendement du 2026-12-24, point 3) — suspendre ou réactiver un membre : la capacité
     * `team.suspend` DANS l'agence de la route, dont l'appelant est PERSONNEL sous son profil actif (TCK-587), plus le
     * court-circuit de l'administrateur principal, comme {@see self::removeMember()}. Les deux portes la jugent :
     * `agencies/{a}/team/{u}/suspend` et `profiles/{p}/suspend`.
     */
    public function suspendMember(User $user, Agency $agency): bool
    {
        if ($user->agitEnConsole() || $agency->primary_admin_id === $user->id) {
            return true;
        }

        return $user->staffAgencyId() === (int) $agency->id
            && $user->canActAt(Capability::TeamSuspend, $agency);
    }

    /**
     * TCK-1498 (P116.01) — changer le rôle SYSTÈME d'un membre (`PUT /api/users/{u}/role`,
     * `PUT /api/agencies/{a}/members/{u}/role`) : `team.assign_role` DANS l'agence, sous le profil
     * actif de cette agence, comme affecter un rôle personnalisé ({@see AgencyRolePolicy::assign()}),
     * plus le court-circuit de l'administrateur principal — même forme que {@see self::removeMember()}.
     * Les deux FormRequest reprenaient « être admin de l'agence active » : un admin dont le rôle
     * retire la capacité promouvait un agent, un agent qui la porte était refusé.
     */
    public function changeMemberRole(User $user, Agency $agency): bool
    {
        if ($user->agitEnConsole() || $agency->primary_admin_id === $user->id) {
            return true;
        }

        return $user->activeProfile()?->agency_id === $agency->id
            && $user->canActAt(Capability::TeamAssignRole, $agency);
    }

    /**
     * TCK-601 (C) — déposer une pièce KYC d'agence et soumettre le dossier : la capacité
     * `agency.update_kyc` DANS l'agence de la route, sous le profil actif de cette agence — même
     * forme que {@see self::removeMember()}. Un rôle personnalisé peut la donner à un membre, la
     * retirer à un admin ; l'administrateur principal ne s'en enferme pas dehors.
     */
    public function updateKyc(User $user, Agency $agency): bool
    {
        if ($user->agitEnConsole() || $agency->primary_admin_id === $user->id) {
            return true;
        }

        return $user->activeProfile()?->agency_id === $agency->id
            && $user->canActAt(Capability::AgencyUpdateKyc, $agency);
    }

    /**
     * TCK-3503 (P291.01 ; ADR-0048, amendement du 2026-12-24) — lire le dossier et ses pièces : la règle
     * d'{@see self::updateKyc()}, sa capacité demandée en lecture. Une agence suspendue relit ce qu'elle a
     * déposé, sans pouvoir y toucher.
     */
    public function viewKyc(User $user, Agency $agency): bool
    {
        if ($user->agitEnConsole() || $agency->primary_admin_id === $user->id) {
            return true;
        }

        return $user->activeProfile()?->agency_id === $agency->id
            && $user->canReadAt(Capability::AgencyUpdateKyc, $agency);
    }

    /**
     * P120.05 (TCK-1530) — lire les CIBLES d'une attribution (`GET /api/agencies/{a}/members` hors
     * administration) : `crm.assign` DANS l'agence de la route, sous le profil actif de cette agence
     * (contrat strict TCK-146), comme {@see PropertyContactLeadPolicy::assign()} juge le geste qu'elle
     * prépare. Décision du porteur (2026-10-22) : l'agent qui détient la capacité n'avait aucune
     * liste où choisir. Le contrôleur borne ce qu'elle rend au personnel joignable, nom seul.
     */
    public function listAssignableStaff(User $user, Agency $agency): bool
    {
        return $user->activeProfile()?->agency_id === $agency->id
            && $user->canActAt(Capability::CrmAssign, $agency);
    }
}
