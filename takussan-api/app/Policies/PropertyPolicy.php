<?php

namespace App\Policies;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Enums\PropertyVisibility;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Model\LeaseService;
use App\Services\Property\BailleurDuBien;
use Illuminate\Database\Eloquent\Model;

/**
 * TCK-074 — authorization for custom property actions (duplicate, bulk routes).
 *
 * ⚠ **TCK-306 — le CRUD standard n'est plus « handled inline ».** Ce docblock disait
 * « Standard CRUD remains handled inline in `PropertyController` via `authorizeAccess` /
 * `authorizeManage` », et c'était vrai de **huit** contrôleurs, pas d'un : `PropertyController`,
 * `PropertyAddressController`, `PropertyAncestorsController`, `PropertyChildrenController`,
 * `PropertyCollaboratorController`, `PropertyMediaController`, `PropertyPriceHistoryController`,
 * `PropertyTagController` — plus `InventoryController::authorizePropertyAccess()` et
 * `MaintenanceRequestController::authorizeAccessProperty()`. Dix copies de la même règle, écrites
 * sous trois formes syntaxiques différentes (`abort_unless($ok, 403)`, une cascade de `return`,
 * une délégation). Elles sont toutes ici désormais, et `scripts/check-controller-authorization.mjs`
 * casse si l'une d'elles revient.
 *
 * The `super_admin` bypass is already wired globally via Gate::before.
 */
class PropertyPolicy extends BasePolicy
{
    /**
     * TCK-306 — lire un bien : propriétaire, périmètre d'agence, ou super-admin.
     *
     * Reprise EXACTE des dix `authorizeAccess()` recensés ci-dessus, qui portaient tous ces trois
     * clauses et rien d'autre.
     *
     * ⚠ **Cette méthode ÉLARGIT `view`, et il faut le dire.** Sans elle, `BasePolicy::view()`
     * s'appliquait avec `viewCapability() === null`, c'est-à-dire **super-admin seul** — l'ability
     * `view` d'un bien refusait donc propriétaire et agence. Elle n'avait **aucun appelant**
     * (mesuré le 2026-08-17 : 0 `can('view', $property)`, 0 `authorize('view', …)` sur ce modèle),
     * si bien que ce refus n'a jamais été observé : c'était une porte murée, pas une porte fermée.
     * La rendre utilisable n'ouvre rien qui ne fût déjà ouvert par les contrôleurs.
     */
    public function view(User $user, Model $model): bool
    {
        if (! $model instanceof Property) {
            return false;
        }

        // TCK-1705 (P153.01) — sur un bien d'agence, `user_id` (le CRÉATEUR, souvent l'agent qui l'a
        // saisi) ne vaut pas titre à lui seul : l'agent retiré ne lit plus le bien.
        // TCK-2031 (P190.07, ADR-0031 § 3) — l'agent SUSPENDU non plus : `user_id` ne vaut titre que
        // pour le bailleur du bien (`BailleurDuBien`, de tout statut : le bailleur bloqué garde la
        // lecture, § 2), ou pour l'auteur qui est encore personnel ACTIF de l'agence du bien.
        if (BailleurDuBien::est($user, $model->user_id, $model->agency_id, $model)
            || ($user->id === $model->user_id && $this->isActiveStaffMemberOf($user, $model->agency_id))) {
            return true;
        }

        if ($this->isStaffOf($user, $model->agency_id)) {
            return true;
        }

        return $user->agitEnConsole();
    }

    /**
     * TCK-306 — reprise de `PropertyMediaController::authorizeView()` : les médias d'un bien
     * PUBLIÉ et public sont lisibles par tout le monde ; sinon il faut les droits d'écriture.
     *
     * La distinction n'est pas cosmétique : c'est la seule règle du lot où la visibilité du
     * modèle, et non l'identité de l'appelant, décide.
     *
     * TCK-587 (vérification adverse, M1) — qui lit le bien en lit les médias. Exiger `update`
     * revenait, depuis ADR-0031, à exiger `properties.update_any` sur le bien d'un autre : l'agent
     * qui relit et publie la proposition d'un bailleur n'en voyait plus les photos. `update`
     * reste une voie d'accès pour qui modifie le bien sans le lire par `view`.
     */
    public function viewMedia(User $user, Property $property): bool
    {
        // TCK-600 (ADR-0048 §1, verif-600 m3) — le bien d'une agence hors ligne a quitté le site :
        // ses médias ne sont plus lisibles par n'importe quel connecté. Ses membres y gardent accès
        // par `view` / `update`.
        if ($property->visibility === PropertyVisibility::Public && $property->published_at !== null
            && $property->agencyIsPublic()) {
            return true;
        }

        return $this->view($user, $property) || $this->update($user, $property);
    }

    /**
     * TCK-587 (ADR-0031) — créer un bien.
     *
     * `properties.create` dans l'agence du profil actif, OU **bailleur actif** de cette agence : il
     * ne crée pas un bien du catalogue, il le PROPOSE — `PropertyController::store` impose alors
     * `draft` + `private`, et le personnel tenant `properties.publish` le publie.
     *
     * Avant ce ticket, aucune autorisation n'atteignait cette méthode : `store` n'appelait rien et
     * `StorePropertyRequest::authorize()` rendait `true`. Tout compte authentifié, client compris,
     * créait un bien.
     */
    public function create(User $user): bool
    {
        if ($user->agitEnConsole()) {
            return true;
        }

        $agencyId = $user->agency_id;
        if ($agencyId === null) {
            return false;
        }

        return $user->can(Capability::PropertiesCreate->value)
            || $user->isOwnerAt((int) $agencyId);
    }

    /**
     * TCK-587 — l'appelant crée-t-il une PROPOSITION (bailleur de l'agence, sans
     * `properties.create`) plutôt qu'un bien de l'agence ? Lu par `PropertyController::store`.
     */
    public function createsProposal(User $user): bool
    {
        return ! $user->agitEnConsole()
            && ! $user->can(Capability::PropertiesCreate->value);
    }

    /**
     * TCK-587 — modifier un bien. L'enum sépare `update_own` et `update_any` (« mes ressources vs
     * toutes les ressources », `docs/features.md` §2.2) ; ce docblock l'annonçait et la méthode ne
     * le faisait pas : auteur OU même agence, sans capacité.
     *
     *  - son propre bien (`user_id`) : `properties.update_own` dans l'agence du bien, pour qui en
     *    est membre ; l'auteur d'un bien sans agence garde son bien, il n'a pas de rôle qui
     *    pourrait porter la capacité. TCK-1705 (P153.01) : l'auteur sans aucun profil dans l'agence
     *    du bien — l'agent retiré qui l'avait saisi — ne le garde plus ; TCK-2031 (P190.07) : ni
     *    l'agent suspendu, l'auteur doit en être le bailleur ou le personnel actif ;
     *  - le bien d'un autre : personnel de l'agence du bien tenant `properties.update_any`.
     */
    public function update(User $user, Model $model): bool
    {
        if (! $model instanceof Property) {
            return false;
        }

        if ($user->agitEnConsole()) {
            return true;
        }

        // TCK-2031 (P190.07) — membre de l'agence au sens du bailleur du bien ou du personnel ACTIF,
        // plus de tout statut (`isMemberOf`).
        if ($user->id === $model->user_id) {
            return $model->agency_id === null
                || ((BailleurDuBien::est($user, $model->user_id, $model->agency_id, $model) || $this->isActiveStaffMemberOf($user, $model->agency_id))
                    && $user->can(Capability::PropertiesUpdateOwn->value, $model));
        }

        return $this->isStaffOf($user, $model->agency_id)
            && $user->can(Capability::PropertiesUpdateAny->value, $model);
    }

    /**
     * TCK-587 — supprimer un bien : `properties.delete` dans l'agence du bien. `destroy`
     * réutilisait `update` : un agent supprimait le bien d'un collègue, et un bailleur celui d'un
     * autre bailleur de l'agence. Un bien sans agence reste à son auteur. TCK-3327 (P273.05) : depuis
     * l'espace de l'agence du bien.
     */
    public function delete(User $user, Model $model): bool
    {
        return $this->agencyGesture($user, $model, Capability::PropertiesDelete);
    }

    /**
     * TCK-587 — publier, dépublier, rendre public, passer en `available` / `published` :
     * `properties.publish` dans l'agence du bien. `publish`/`unpublish` réutilisaient `update`, et
     * `PUT …/status` comme `PUT …/visibility` en étaient deux contournements.
     */
    public function publish(User $user, Property $property): bool
    {
        if ($property->agency_id === null) {
            return $user->agitEnConsole() || $user->id === $property->user_id;
        }

        // TCK-3327 (P273.05) — depuis l'espace de l'agence du bien.
        return $user->agitEnConsole()
            || (self::dansLEspaceDe($user, $property->agency_id)
                && $this->toucheLeBien($user, $property)
                && $this->publishAt($user, $property->agency_id));
    }

    /**
     * P209.01 (TCK-2175) — `publish` jugé pour une AGENCE, quand le bien n'existe pas encore : la
     * création qui pose un statut publiant ou `visibility=public` (`StorePropertyRequest`). Même
     * règle que pour un bien de l'agence : `properties.publish` et un profil dans l'agence.
     */
    public function publishAt(User $user, mixed $agencyId): bool
    {
        if ($user->agitEnConsole()) {
            return true;
        }

        $agency = $agencyId === null ? null : Agency::query()->find((int) $agencyId);

        return $agency !== null
            && $this->isMemberOf($user, $agency->id)
            && $user->can(Capability::PropertiesPublish->value, $agency);
    }

    private function agencyGesture(User $user, Model $model, Capability $capability): bool
    {
        if (! $model instanceof Property) {
            return false;
        }

        if ($user->agitEnConsole()) {
            return true;
        }

        if ($model->agency_id === null) {
            return $user->id === $model->user_id;
        }

        return self::dansLEspaceDe($user, $model->agency_id)
            && $this->toucheLeBien($user, $model)
            && $user->can($capability->value, $model);
    }

    /**
     * TCK-3643 (P311.01, ADR-0031 § 2) — le bien est à l'appelant, ou l'appelant est personnel de son
     * agence. Un profil quelconque ne suffit pas : le bien d'un autre bailleur est étranger au bailleur,
     * même quand son rôle personnalisé porte la capacité.
     */
    private function toucheLeBien(User $user, Property $property): bool
    {
        return BailleurDuBien::est($user, $property->user_id, $property->agency_id, $property)
            || $this->isStaffOf($user, $property->agency_id);
    }

    /**
     * TCK-2031 (P190.07, ADR-0031 § 3) — un profil de PERSONNEL (agent, admin d'agence) au statut
     * actif dans l'agence, quel que soit le profil actif de la requête : l'agent de deux agences garde
     * le bien qu'il a saisi dans l'autre (`AgencySuspendedWriteLockTest`), l'agent suspendu non.
     */
    private function isActiveStaffMemberOf(User $user, mixed $agencyId): bool
    {
        return $agencyId !== null
            && $user->activeProfileTypesAt((int) $agencyId)
                ->contains(fn (string $type): bool => in_array($type, ['agent', 'agency_admin'], true));
    }

    /** Un profil (de tout statut) dans l'agence : c'est ce qui fait qu'un rôle juge l'auteur. */
    private function isMemberOf(User $user, mixed $agencyId): bool
    {
        if ($agencyId === null) {
            return false;
        }

        $agencyId = (int) $agencyId;

        return $user->hasProfileAt($agencyId, OwnerProfile::class)
            || $user->hasProfileAt($agencyId, AgentProfile::class)
            || $user->hasProfileAt($agencyId, AgencyAdminProfile::class);
    }

    /**
     * TCK-591 §5 — les prospects qu'un bien intéresse sont un fichier de l'AGENCE : seul son
     * personnel les voit, jamais le bailleur du bien (qui n'est pas son personnel).
     *
     * TCK-587 — l'appelant est PERSONNEL de l'agence du bien, celle de son profil actif.
     */
    public function matchProspects(User $user, Property $property): bool
    {
        return $this->isStaffOf($user, $property->agency_id);
    }

    /**
     * TCK-2364 (P241.01, P241.03 ; ADR-0049, amendement du 2026-10-25) — écrire et lire la part de
     * commission des collaborateurs du bien (`commission_share`) : la ventilation de la commission
     * de l'agence, jugée par la règle de ses termes ({@see LeaseService::maySetCommissionTerms()},
     * personnel de l'agence du bien qui tient `leases.create`). `update` ne suffit pas : le
     * bailleur, débiteur de la commission, le tient par `properties.update_own`.
     */
    public function manageCommissionShares(User $user, Property $property): bool
    {
        return LeaseService::maySetCommissionTerms($user, $property->agency_id);
    }

    /**
     * Duplicate requires update rights on the source property.
     */
    public function duplicate(User $user, Property $property): bool
    {
        return $this->update($user, $property);
    }

    /**
     * TCK-817 (P22.02) — entrer dans `bulk-archive` ou `bulk-assign` : `properties.update_own` ou
     * `properties.update_any` à l'agence ACTIVE, les deux capacités dont `update` juge chaque ligne.
     * Le service juge ensuite bien par bien. `bulkArchive()` rendait `$user !== null`, toujours vrai :
     * tout compte connecté entrait, et le bilan lui disait quels biens existent.
     */
    public function bulkUpdate(User $user): bool
    {
        return $user->agency_id !== null
            && ($user->can(Capability::PropertiesUpdateOwn->value) || $user->can(Capability::PropertiesUpdateAny->value));
    }

    /** TCK-817 (P22.02) — entrer dans `bulk-visibility` : `properties.publish` à l'agence active. */
    public function bulkPublish(User $user): bool
    {
        return $user->agency_id !== null && $user->can(Capability::PropertiesPublish->value);
    }

    /**
     * TCK-999 (P15.06, Q5 ; ADR-0036, amendement du 2026-10-19, voie 3) — « changer le titulaire » :
     * l'admin ACTIF de l'agence du bien, seul (le super-admin par `Gate::before`). Le geste décide à
     * qui vont des loyers : ni l'agent titulaire, ni `properties.update_any`, ni le bailleur. Ce que le
     * bien peut devenir (jamais depuis un bailleur, vers un bailleur actif) se juge à part, en 422,
     * par `PropertyOwnerTransfer::refus()`.
     */
    public function transferOwner(User $user, Property $property): bool
    {
        return self::dansLEspaceDe($user, $property->agency_id) && $user->isAgencyAdminAt((int) $property->agency_id);
    }

    /**
     * TCK-086 — re-parenting requires update rights on the child AND on the
     * candidate parent (when one is provided). Detaching to root only needs
     * update rights on the child.
     */
    public function updateParent(User $user, Property $child, ?Property $newParent = null): bool
    {
        if (! $this->update($user, $child)) {
            return false;
        }

        if ($newParent === null) {
            return true;
        }

        return $this->update($user, $newParent);
    }
}
