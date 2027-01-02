<?php

namespace App\Services\Membership;

use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\Capability;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\PlatformAbility;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\PlatformProfile;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Support\MemoDeLecture;
use App\Support\Plateforme\ConsoleCourante;
use Closure;
use Illuminate\Support\Collection;

/**
 * TCK-278 → TCK-279 — Résolveur de capacités. Mappe `(User, Capability,
 * ?Agency)` → bool en consultant les profils du user.
 *
 * Phase 1 (TCK-278) : table de vérité code-defined par type de profil.
 * Phase 2 (TCK-279) : consulte le pivot `agency_role_capabilities` via le
 * pointeur `agency_role_id` du profil. **La signature publique de cette
 * classe n'a pas bougé** — les sites d'appel `$user->canActAt(Capability,
 * ?Agency)` sont intacts, ce que garde
 * `MembershipCapabilityResolverSignatureTest`.
 *
 * Phase 3 (TCK-315, ADR-0016) : la branche `service_provider` rejoint le
 * pivot elle aussi, via `service_provider_agency_collaborations.agency_role_id`.
 * **Plus aucun chemin d'autorisation ne court-circuite le pivot** — cette
 * classe ne lit plus {@see SystemRoleCapabilities} du tout.
 *
 * La table de vérité phase 1 n'a pas disparu : elle a été extraite dans
 * {@see SystemRoleCapabilities} et sert désormais de **seed** aux rôles
 * système de chaque agence. Un rôle personnalisé s'en écarte librement.
 *
 * Phase 4 (TCK-395) : les `RoleDelegation` actives sont consultées ICI, et
 * plus seulement par `hasActiveAgencyDelegation()`. Deux défauts mesurés le
 * 2026-08-27 en sont la cause :
 *
 *  1. `config('role_delegations.delegable_roles')` offrait `agency_admin`,
 *     `agent` et `owner`, mais les six sites d'appel du dépôt n'interrogeaient
 *     QUE `'agency_admin'`. Déléguer `agent` ou `owner` écrivait une ligne,
 *     émettait trois événements, envoyait deux notifications, s'affichait
 *     « Active » — et n'accordait **rien, nulle part**.
 *  2. La délégation était **le seul chemin du dépôt où une capacité
 *     s'obtenait sans passer par le pivot `agency_role_capabilities`** : le
 *     délégant pouvait accorder la chaîne `'agency_admin'` en entier, donc
 *     PLUS que ce que son propre `AgencyRole` porte depuis TCK-279. C'est
 *     exactement ce que TCK-315 avait fermé pour la branche prestataire ;
 *     celui-ci était resté ouvert.
 *
 * Modèle additif : si plusieurs profils dans la même agence accordent la
 * capacité, l'autorisation est OR (au moins un profil suffit).
 */
class MembershipCapabilityResolver
{
    /**
     * L'amorce de {@see self::primed()}. Les sortes `null` sont paresseuses : chargées à la première
     * demande, pour tous les couples de l'amorce.
     *
     * TCK-2739 — `roles`, `collaborations`, `delegations`, `system_roles` et `platform` portent des
     * LIGNES (identifiants de rôle, délégations), jamais un verdict : `AgencyRoleCapabilityCache`
     * reste lu à chaque jugement, et le délégant reste rejugé en propre.
     *
     * @var array{users: array<int, true>, agencies: array<int, true>, staff: array<string, true>, agent: array<string, true>, owner: array<string, true>, blocked_owner: array<string, true>|null, owner_any: array<string, true>|null, roles: array<string, list<int>>, collaborations: array<string, list<int>>|null, delegations: array<string, \Illuminate\Database\Eloquent\Collection<int, RoleDelegation>>|null, system_roles: array<int, array<string, int>>|null, platform: array<int, PlatformProfileLevel>|null}|null
     */
    private static ?array $amorce = null;

    /** TCK-4104 — la relation de `User` qui porte chaque profil d'agence ({@see User::activeProfileRowsRead()}). */
    private const RELATIONS = [
        OwnerProfile::class => 'ownerProfiles',
        AgentProfile::class => 'agentProfiles',
        AgencyAdminProfile::class => 'agencyAdminProfiles',
    ];

    public function __construct(
        private readonly AgencyRoleCapabilityCache $cache,
    ) {}

    /**
     * @return bool Vrai si l'un des profils actifs du user — plateforme ou
     *              dans l'agence cible — accorde la capacité demandée.
     */
    public function allows(User $user, Capability $capability, ?Agency $agency = null): bool
    {
        if ($this->resolveDirect($user, $capability, $agency)) {
            return true;
        }

        if ($agency === null) {
            return false;
        }

        return $this->delegationAllows($user, $capability, $agency);
    }

    /**
     * TCK-3503 (P291.01 ; ADR-0048, amendement du 2026-12-24) — la même question posée pour LIRE : le verrou de
     * suspension ne la ferme pas, délégations comprises. Réservée aux lectures que l'ADR nomme (reversements et leur
     * export, rôles, dossier, relevés bancaires, tableau de bord, crédits), quand une capacité de geste les garde. Un
     * geste se juge par {@see self::allows()} : `CapaciteEnLectureRecensementTest` tient la liste des appelants.
     */
    public function allowsReading(User $user, Capability $capability, ?Agency $agency = null): bool
    {
        if ($this->resolveDirect($user, $capability, $agency, enLecture: true)) {
            return true;
        }

        return $agency !== null && $this->delegationAllows($user, $capability, $agency, enLecture: true);
    }

    /**
     * TCK-457 — les capacités accordées parmi `$capabilities`, en UNE passe.
     *
     * **Ce n'est pas un cache : c'est un chargement groupé, et la distinction
     * est toute la sécurité de cette méthode.** Rien ne survit à la passe —
     * ni entre deux requêtes HTTP, ni entre deux appels — donc il n'y a rien à
     * invalider. Une mémoïsation par `(user, agence, capacité)` avait été
     * essayée en revue de TCK-395 : elle fait rougir 4 des 10 cas de
     * `RoleDelegationCapabilityTest`, et surtout **la fenêtre n'a rien à quoi
     * s'accrocher** : aucun événement n'est émis quand l'horloge franchit
     * `ends_at`. Un TTL bornerait la péremption, or une fenêtre d'autorisation
     * périmée est exactement ce que cette borne existe pour fermer.
     *
     * Ce que la passe groupe, et rien d'autre :
     *
     *  1. les délégations actives du couple `(user, agence)` — un `SELECT` au
     *     lieu d'un par capacité refusée ; c'était le +20 % mesuré du ticket ;
     *  2. leur délégant, chargé en relation plutôt qu'un par ligne ;
     *  3. les rôles SYSTÈME de l'agence, sans quoi le N+1 se serait seulement
     *     déplacé sur `agency_roles`.
     *
     * ⚠ Le chargement est PARESSEUX : tant qu'aucune capacité n'est refusée en
     * propre, aucune requête de délégation n'est émise. C'est ce qui préserve
     * le coût nul du chemin super-admin, qui court-circuite tout.
     *
     * ⚠ `resolveDirect()` reste appelé par capacité, sur le user comme sur le
     * délégant. Le grouper demanderait de retenir un VERDICT, c'est-à-dire
     * précisément le cache que ce ticket refuse.
     *
     * @param  iterable<Capability>  $capabilities
     * @param  bool  $enLecture  la question de {@see self::allowsReading()} plutôt que celle de {@see self::allows()}
     * @return list<Capability>
     */
    public function filterAllowed(User $user, iterable $capabilities, ?Agency $agency = null, bool $enLecture = false): array
    {
        $granted = [];

        /** @var \Illuminate\Database\Eloquent\Collection<int,RoleDelegation>|null $delegations */
        $delegations = null;
        /** @var array<string,int>|null $systemRoleIds */
        $systemRoleIds = null;

        foreach ($capabilities as $capability) {
            if ($this->resolveDirect($user, $capability, $agency, $enLecture)) {
                $granted[] = $capability;

                continue;
            }

            if ($agency === null) {
                continue;
            }

            if ($delegations === null) {
                $delegations = $this->loadActiveDelegations($user, $agency);
                $systemRoleIds = $delegations->isEmpty()
                    ? []
                    : $this->loadSystemRoleIds((int) $agency->id);
            }

            if ($this->delegationsAllow($delegations, $systemRoleIds ?? [], $capability, $agency, $enLecture)) {
                $granted[] = $capability;
            }
        }

        return $granted;
    }

    /**
     * Les capacités que le user tient EN PROPRE, délégations exclues.
     *
     * TCK-395 (revue) — exposée parce qu'un geste au moins doit pouvoir exiger
     * la détention propre : **déléguer**. `RoleDelegationPolicy` l'emprunte.
     * Laisser ce geste passer par `allows()` rendait le droit de déléguer
     * lui-même délégable, et fabriquait exactement le défaut que TCK-395
     * ferme — cf. le docblock de la policy.
     */
    public function allowsDirectly(User $user, Capability $capability, ?Agency $agency = null): bool
    {
        return $this->resolveDirect($user, $capability, $agency);
    }

    /**
     * Les capacités que le user tient de LUI-MÊME — profil plateforme ou
     * `AgencyRole` porté par un de ses profils dans l'agence. **Aucune
     * délégation n'est consultée ici, et c'est structurel** : c'est cette
     * méthode que {@see self::delegationAllows()} appelle sur le DÉLÉGANT,
     * ce qui rend la délégation non transitive par construction. Un délégué
     * ne peut donc pas re-déléguer ce qu'il n'a lui-même que par délégation,
     * et deux délégations croisées ne peuvent pas s'entre-accorder un droit
     * que personne ne détient.
     */
    private function resolveDirect(User $user, Capability $capability, ?Agency $agency, bool $enLecture = false): bool
    {
        if ($this->resolvePlatform($user, $capability)) {
            return true;
        }

        if ($agency === null) {
            return false;
        }

        if (! $enLecture && $this->lockedBySuspension($capability, $agency)) {
            return false;
        }

        return $this->resolveAgencyScoped($user, $capability, $agency);
    }

    /**
     * TCK-600 (ADR-0048 §4) — dans une agence `suspended`, aucune capacité d'écriture ; la lecture
     * et l'export restent. C'est le SECOND chemin du verrou : `EnsureAgencyWritable` ne voit que
     * le profil actif de la requête, et un membre de deux agences qui agirait sur la suspendue
     * depuis le profil de l'autre (ou sans profil actif) est refusé ici. La délégation passe par
     * `resolveDirect()` sur le délégant : elle est refusée du même coup.
     */
    private function lockedBySuspension(Capability $capability, Agency $agency): bool
    {
        return $agency->status === AgencyStatus::Suspended
            && ! in_array($capability, self::KEPT_WHEN_SUSPENDED, true);
    }

    /** TCK-600 (ADR-0048 §4) — ce qu'un membre d'une agence suspendue garde : lire et exporter. */
    private const KEPT_WHEN_SUSPENDED = [
        Capability::CrmViewAll,
        Capability::CrmExport,
        Capability::PaymentsExport,
        Capability::ReportsViewGlobal,
        Capability::ReportsExport,
    ];

    /**
     * Branche délégation — TCK-395.
     *
     * Une délégation active accorde la capacité `$capability` si, et seulement
     * si, les DEUX conditions tiennent :
     *
     *  1. le **rôle système** du type délégué, dans cette agence, la porte —
     *     c'est ce qui donne enfin un sens à `agent` et `owner`, et ce qui fait
     *     passer la délégation par le pivot `agency_role_capabilities` comme
     *     tout le reste depuis TCK-315 ;
     *  2. le **délégant la détient encore lui-même**, en propre. C'est la
     *     borne qui manquait : `RoleDelegationService::create()` vérifie
     *     l'auto-délégation, l'appartenance à l'agence et le statut
     *     d'administrateur principal — il ne compare **jamais** le rôle
     *     délégué aux capacités du délégant.
     *
     * ⚠ La borne est évaluée **à la lecture**, pas figée à la création. Un
     * délégant dépouillé de X après coup cesse de conférer X, ce qu'un
     * instantané pris à l'écriture ne saurait pas faire. C'est aussi ce qui
     * permet au test d'AC1 de prouver la borne *par exécution d'un geste*
     * derrière la délégation plutôt que par un assert sur un champ.
     *
     * ⚠ La fenêtre d'activité n'est plus écrite ici — TCK-456.
     *
     * Ce docblock disait, jusqu'au 2026-08-29 : « la fenêtre reprend celle de
     * `hasActiveAgencyDelegation()` et **non** `RoleDelegation::scopeActive()`,
     * qui exige en plus `ends_at >= now()` ». C'était juste, et c'était le
     * problème : la même règle était écrite trois fois, la divergence était
     * documentée au lieu d'être fermée, et rien ne rougissait si l'une des
     * trois bougeait seule.
     *
     * `scopeActive()` porte désormais **exactement** cette fenêtre — la
     * permissive, celle qui autorisait déjà — et les trois l'empruntent.
     * `RoleDelegationActivityWindowTest` les lie aux bornes.
     */
    private function delegationAllows(User $user, Capability $capability, Agency $agency, bool $enLecture = false): bool
    {
        $delegations = $this->loadActiveDelegations($user, $agency);
        if ($delegations->isEmpty()) {
            return false;
        }

        return $this->delegationsAllow(
            $delegations,
            $this->loadSystemRoleIds((int) $agency->id),
            $capability,
            $agency,
            $enLecture,
        );
    }

    /**
     * Le verdict de la branche délégation sur un jeu de lignes DÉJÀ chargé.
     *
     * Extrait de {@see self::delegationAllows()} par TCK-457 pour que le
     * chemin unitaire et la passe groupée aient **un seul corps** — c'est la
     * même leçon que TCK-456 sur la fenêtre : deux écritures d'une même règle
     * ne divergent pas le jour où on les écrit.
     *
     * @param  Collection<int,RoleDelegation>  $delegations
     * @param  array<string,int>  $systemRoleIds  type de rôle → id du rôle SYSTÈME de l'agence
     */
    private function delegationsAllow(
        Collection $delegations,
        array $systemRoleIds,
        Capability $capability,
        Agency $agency,
        bool $enLecture = false,
    ): bool {
        // Vérification de TCK-2668 (D3, décision de la session du 2026-11-12) — une délégation ne se
        // redélègue pas (ADR-0035) : `team.delegate_role` ne s'obtient jamais par elle. Le remplaçant
        // qui « peut agir » à la place d'un admin la recevait dans `/me/capabilities`, quand
        // `RoleDelegationPolicy` juge la détention PROPRE (`canActDirectlyAt`) : l'écran lui offrait
        // « Déclarer », « Modifier » et « Terminer l'absence », et l'API rendait 403 à chacun.
        if ($capability === Capability::TeamDelegateRole) {
            return false;
        }

        foreach ($delegations as $delegation) {
            $type = AgencyRoleBaseType::tryFrom((string) $delegation->role);
            if ($type === null) {
                continue;
            }

            $roleId = $systemRoleIds[$type->value] ?? null;
            if ($roleId === null || ! $this->cache->allows($roleId, $capability)) {
                continue;
            }

            $delegator = $delegation->delegator;
            if ($delegator === null) {
                continue;
            }

            if ($this->resolveDirect($delegator, $capability, $agency, $enLecture)) {
                return true;
            }
        }

        return false;
    }

    /**
     * Les délégations actives du couple `(user, agence)`, délégant compris.
     *
     * Le délégant est chargé en relation et non ligne par ligne : sa capacité
     * est réévaluée à CHAQUE lecture (borne de TCK-395), mais sa LIGNE n'a
     * aucune raison d'être relue une fois par délégation.
     *
     * ⚠⚠ **NE PAS MÉMOÏSER CE RÉSULTAT.** Cette méthode est appelée en boucle,
     * et un `static $memo` par `(user, agence)` a l'air d'être l'optimisation
     * évidente. Mesuré (TCK-457, ablation F) : le compteur de requêtes reste
     * IMPECCABLE — 296/1/1, exactement comme sans mémoïsation — et cinq tests
     * passent au rouge, dont trois des dix de `RoleDelegationCapabilityTest`.
     *
     * *Un chargement groupé et une mémoïsation sont indiscernables au compteur
     * de requêtes, et opposés au compteur de tests.* C'est le genre
     * d'optimisation qu'une revue de performance approuve et qu'une revue de
     * correction refuse. Les gardes qui rougissent :
     * `RoleDelegationBulkResolutionTest::test_une_delegation_echue_par_lhorloge_cesse_daccorder_a_la_requete_suivante()`
     * — car **rien n'émet d'événement quand l'horloge franchit `ends_at`** :
     * cette fenêtre-là n'a aucune histoire d'invalidation à écrire.
     *
     * @return \Illuminate\Database\Eloquent\Collection<int,RoleDelegation>
     */
    private function loadActiveDelegations(User $user, Agency $agency): \Illuminate\Database\Eloquent\Collection
    {
        // TCK-2739 — dans une amorce, les délégations en vigueur de TOUS ses couples, chargées en une
        // fois avec leur délégant : même portée (`enVigueur()`), mêmes lignes. Ce sont des lignes, pas
        // un verdict : le délégant est rejugé en propre à chaque lecture.
        $couple = self::couvert((int) $user->id, (int) $agency->id);
        if ($couple !== null) {
            return self::paresseuse('delegations', fn (array $amorce): array => RoleDelegation::query()
                ->with('delegator')
                ->whereIn('user_id', array_keys($amorce['users']))
                ->whereIn('agency_id', array_keys($amorce['agencies']))
                ->enVigueur()
                ->get()
                ->groupBy(fn (RoleDelegation $d): string => $d->user_id.':'.$d->agency_id)
                ->map(fn ($groupe) => new \Illuminate\Database\Eloquent\Collection($groupe->all()))
                ->all())[$couple] ?? new \Illuminate\Database\Eloquent\Collection;
        }

        // TCK-4104 — des LIGNES, pas un verdict, et pour la seule durée d'une lecture ({@see MemoDeLecture}) : la requête
        // suivante les relit, l'horloge garde donc sa prise sur `ends_at`.
        return MemoDeLecture::retenir("delegations:{$user->id}:{$agency->id}", fn () => RoleDelegation::query()
            ->with('delegator')
            ->where('user_id', $user->id)
            ->where('agency_id', (int) $agency->id)
            ->enVigueur()
            ->get());
    }

    /**
     * Les rôles SYSTÈME de l'agence, indexés par type — en une requête.
     *
     * On vise `is_system` et non un rôle personnalisé : une délégation nomme un
     * TYPE (`agent`, `owner`, `agency_admin`), pas un rôle précis — et une
     * agence peut porter plusieurs rôles personnalisés du même type. Le rôle
     * système est le seul qu'il y ait exactement un par type et par agence,
     * ce qui est aussi ce qui rend cette table indexable par `$type->value`.
     *
     * @return array<string,int>
     */
    private function loadSystemRoleIds(int $agencyId): array
    {
        // TCK-2739 — dans une amorce, les rôles système de toutes ses agences, en une requête.
        if (self::$amorce !== null && isset(self::$amorce['agencies'][$agencyId])) {
            return self::paresseuse('system_roles', fn (array $amorce): array => self::systemRoleIdsOf(array_keys($amorce['agencies'])))[$agencyId] ?? [];
        }

        return MemoDeLecture::retenir("roles_systeme:{$agencyId}", fn (): array => self::systemRoleIdsOf([$agencyId])[$agencyId] ?? []);
    }

    /**
     * @param  list<int>  $agencyIds
     * @return array<int, array<string,int>> agence → type de rôle → id du rôle SYSTÈME
     */
    private static function systemRoleIdsOf(array $agencyIds): array
    {
        $map = [];

        $roles = AgencyRole::query()
            ->whereIn('agency_id', $agencyIds)
            ->where('is_system', true)
            ->get(['id', 'agency_id', 'base_profile_type']);

        foreach ($roles as $role) {
            $type = $role->base_profile_type;
            $key = $type instanceof AgencyRoleBaseType ? $type->value : (string) $type;
            $map[(int) $role->agency_id][$key] = (int) $role->id;
        }

        return $map;
    }

    /**
     * Branche PlatformProfile. `super_admin` court-circuite tout. Non concernée par
     * TCK-279 : un `PlatformProfile` n'a pas d'`AgencyRole` (pas d'agence
     * à scoper — cf. Règle 6, dernier point).
     *
     * TCK-600 (ADR-0047 §3) — `support` et `viewer` n'ont plus AUCUNE capacité d'agence. Leurs
     * listes blanches (`crm.view_all`, `crm.export`, `payments.export`… sur n'importe quelle
     * agence) ouvraient les données d'agence par les routes d'agence, hors de la console et de
     * son journal. Un opérateur de ces niveaux agit par `/api/admin` et ses gestes
     * ({@see PlatformAbility}), jamais par une capacité d'agence.
     */
    private function resolvePlatform(User $user, Capability $capability): bool
    {
        // TCK-2739 — `activePlatformLevel()` lit l'amorce ({@see self::niveauPlateformeAmorce()}).
        // ADR-0144 § 2 — dans la console seulement : dans `/app`, le super-admin n'a que les capacités de
        // ses propres profils.
        return ConsoleCourante::estActive()
            && $user->activePlatformLevel() === PlatformProfileLevel::SuperAdmin;
    }

    /**
     * Branche agency-scoped. On agrège les capacités accordées par chaque
     * profil actif du user dans `$agency` (modèle additif). Chaque profil
     * répond via SON `AgencyRole` — un rôle personnalisé peut donc être
     * plus, ou moins, permissif que le rôle système de son type.
     */
    private function resolveAgencyScoped(User $user, Capability $capability, Agency $agency): bool
    {
        $agencyId = (int) $agency->id;

        foreach (AgencyRoleBaseType::assignableTypes() as $type) {
            if ($this->roleAllows($user, $agencyId, $type, $capability)) {
                return true;
            }
        }

        return $this->serviceProviderRoleAllows($user, $agencyId, $capability);
    }

    /**
     * Branche prestataire — TCK-315 (ADR-0016).
     *
     * `ServiceProviderProfile` n'a pas de pointeur `agency_role_id` et n'en
     * aura pas : il est user-scopé (`user_id` UNIQUE, aucune colonne
     * `agency_id`) et sert N agences. C'est sa COLLABORATION qui porte le
     * rôle, une par agence — d'où une requête différente de
     * {@see self::roleAllows()}, et non un traitement différent.
     *
     * Auparavant, cette branche répondait depuis `SystemRoleCapabilities`
     * pour tout prestataire collaborant avec l'agence. Le verdict était le
     * même par défaut — le catalogue est la source du rôle système seedé —
     * mais un rôle PERSONNALISÉ créé pour un prestataire n'avait aucun
     * effet, et rien ne le disait.
     */
    private function serviceProviderRoleAllows(User $user, int $agencyId, Capability $capability): bool
    {
        $couple = self::couvert((int) $user->id, $agencyId);
        $roleIds = $couple !== null
            // TCK-2739 — les collaborations de tous les couples de l'amorce, même portée qu'ici
            // (actives, à rôle, profil de prestataire non supprimé — c'est le `whereHas` qui le porte).
            ? (self::paresseuse('collaborations', fn (array $amorce): array => ServiceProviderAgencyCollaboration::query()
                ->whereIn('agency_id', array_keys($amorce['agencies']))
                ->where('status', CollaborationStatus::Active->value)
                ->whereNotNull('agency_role_id')
                ->whereHas('serviceProviderProfile', fn ($query) => $query->whereIn('user_id', array_keys($amorce['users'])))
                ->select(['agency_id', 'agency_role_id'])
                ->addSelect(['prestataire_user_id' => ServiceProviderProfile::query()->select('user_id')
                    ->whereColumn('service_provider_profiles.id', 'service_provider_agency_collaborations.service_provider_profile_id')])
                ->toBase()
                ->get()
                ->groupBy(fn ($row): string => $row->prestataire_user_id.':'.$row->agency_id)
                ->map(fn ($groupe): array => $groupe->pluck('agency_role_id')->map(fn ($id): int => (int) $id)->all())
                ->all())[$couple] ?? [])
            : MemoDeLecture::retenir("collaborations:{$user->id}:{$agencyId}", fn () => ServiceProviderAgencyCollaboration::query()
                ->where('agency_id', $agencyId)
            // TCK-592 (B13) — seule une collaboration ACTIVE porte un rôle qui agit.
                ->where('status', CollaborationStatus::Active->value)
                ->whereNotNull('agency_role_id')
                ->whereHas('serviceProviderProfile', fn ($query) => $query->where('user_id', $user->id))
                ->pluck('agency_role_id'));

        foreach ($roleIds as $roleId) {
            if ($this->cache->allows((int) $roleId, $capability)) {
                return true;
            }
        }

        return false;
    }

    /**
     * TCK-587 (ADR-0031 §1) — l'agence du profil actif si l'utilisateur y est PERSONNEL, sinon `null`.
     *
     * C'est le seul prédicat de périmètre d'agence du dépôt : toute clause qui ouvrait une ressource
     * sur `$user->agency_id === $model->agency_id` le lit désormais. Cette comparaison-là était vraie
     * pour un BAILLEUR de l'agence — `getAgencyIdAttribute()` rend l'agence du profil actif quel que
     * soit son type —, si bien que chaque bailleur lisait et modifiait les baux, loyers et versements
     * de tous les autres. `scripts/check-agency-scope-clause.mjs` refuse qu'on la réécrive.
     *
     * L'agence est celle du profil actif (contrat TCK-146) ; le profil actif n'a pas besoin d'être
     * lui-même un profil de personnel : un bailleur qui est aussi agent de la même agence est
     * personnel quel que soit celui des deux que l'auto-bascule a retenu.
     */
    public function staffAgencyId(User $user): ?int
    {
        $agencyId = $user->agency_id;
        if ($agencyId === null) {
            return null;
        }

        return $this->isStaffAt($user, (int) $agencyId) ? (int) $agencyId : null;
    }

    /**
     * TCK-587 (ADR-0031 §1) — l'utilisateur est-il personnel de cette agence : un `AgentProfile` ou un
     * `AgencyAdminProfile` ACTIF, ou une `RoleDelegation` EN VIGUEUR (`scopeEnVigueur`, TCK-2202 :
     * active, le délégué y garde un profil actif et l'auteur y est encore personnel) de rôle `agent` / `agency_admin` ?
     *
     * La délégation compte : sans elle, déléguer `agent` conférerait des capacités (TCK-395) que le
     * périmètre rendrait inutilisables. Exposée pour juger un TIERS — la cible d'une affectation
     * (`PropertyController::assignAgent`) — là où {@see self::staffAgencyId()} juge l'appelant.
     */
    public function isStaffAt(User $user, int $agencyId): bool
    {
        if (($amorce = self::amorce('staff', (int) $user->id, $agencyId)) !== null) {
            return $amorce;
        }

        return MemoDeLecture::retenir("personnel:{$user->id}:{$agencyId}", fn (): bool => $this->lirePersonnel($user, $agencyId));
    }

    private function lirePersonnel(User $user, int $agencyId): bool
    {
        foreach ([AgencyRoleBaseType::Agent, AgencyRoleBaseType::AgencyAdmin] as $type) {
            $class = $type->profileClass();
            if ($class !== null && ($user->activeProfileRowsRead(self::RELATIONS[$class])?->contains(fn ($p): bool => (int) $p->agency_id === $agencyId)
                ?? $class::query()
                    ->where('user_id', $user->id)
                    ->where('agency_id', $agencyId)
                    ->active()
                    ->exists())) {
                return true;
            }
        }

        return RoleDelegation::query()
            ->where('user_id', $user->id)
            ->where('agency_id', $agencyId)
            ->whereIn('role', [AgencyRoleBaseType::Agent->value, AgencyRoleBaseType::AgencyAdmin->value])
            ->enVigueur()
            ->exists();
    }

    /**
     * TCK-603 (ADR-0059 §6, verif-603 m4) — juge en trois requêtes, pour une PAGE entière, ce que
     * {@see self::isStaffAt()}, `User::isAgentAt()` et `User::isOwnerAt()` jugeraient une ligne à la
     * fois : `primary_contact` et `is_agent` en posaient jusqu'à six par bien sur la liste.
     *
     * L'amorce ne vaut que pendant `$callback`, et pour les seuls couples (utilisateur, agence) des
     * deux listes : hors d'elles, chaque jugement reste une requête. Mêmes portées (`active()`) que les
     * jugements unitaires — une amorce qui jugerait autrement serait une seconde règle.
     *
     * @template T
     *
     * @param  iterable<int|string|null>  $userIds
     * @param  iterable<int|string|null>  $agencyIds
     * @param  Closure(): T  $callback
     * @return T
     */
    public static function primed(iterable $userIds, iterable $agencyIds, Closure $callback): mixed
    {
        $users = collect($userIds)->filter()->map(fn ($id) => (int) $id)->unique()->values()->all();
        $agencies = collect($agencyIds)->filter()->map(fn ($id) => (int) $id)->unique()->values()->all();
        if ($users === [] || $agencies === [] || self::$amorce !== null) {
            return $callback();
        }

        $couples = fn ($query) => $query->whereIn('user_id', $users)->whereIn('agency_id', $agencies)
            ->get(['user_id', 'agency_id'])
            ->mapWithKeys(fn ($row) => [$row->user_id.':'.$row->agency_id => true])
            ->all();
        // TCK-2739 — les trois requêtes de profils actifs rendent aussi leur `agency_role_id` : la
        // portée est celle de `roleAllows()`, et le rôle ne coûte aucune requête de plus. Une LISTE
        // par (utilisateur, agence, type) : rien n'interdit deux profils du même type.
        $roles = [];
        $profils = function (AgencyRoleBaseType $type) use ($users, $agencies, &$roles): array {
            $rows = $type->profileClass()::query()->active()
                ->whereIn('user_id', $users)->whereIn('agency_id', $agencies)
                ->get(['user_id', 'agency_id', 'agency_role_id']);
            $couples = [];
            foreach ($rows as $row) {
                $couples[$row->user_id.':'.$row->agency_id] = true;
                if ($row->agency_role_id !== null) {
                    $roles[$row->user_id.':'.$row->agency_id.':'.$type->value][] = (int) $row->agency_role_id;
                }
            }

            return $couples;
        };
        $agent = $profils(AgencyRoleBaseType::Agent);
        $staff = $agent
            + $profils(AgencyRoleBaseType::AgencyAdmin)
            + $couples(RoleDelegation::query()
                ->whereIn('role', [AgencyRoleBaseType::Agent->value, AgencyRoleBaseType::AgencyAdmin->value])
                ->enVigueur());

        self::$amorce = [
            'users' => array_fill_keys($users, true),
            'agencies' => array_fill_keys($agencies, true),
            'staff' => $staff,
            'agent' => $agent,
            'owner' => $profils(AgencyRoleBaseType::Owner),
            // TCK-1867 (P189.01) — jugé à la première demande seulement : seule une liste qui sert
            // les verdicts d'écriture d'un bailleur (`landlordWrites`) le lit.
            'blocked_owner' => null,
            // TCK-2655 (vérification adverse) — un profil propriétaire de TOUT statut, la portée de
            // `BailleurDuBien::est()` (le bailleur suspendu garde la lecture) ; `owner` ci-dessus est
            // `active()`, celle de `isMemberAt()`. Jugé à la première demande, comme `blocked_owner`.
            'owner_any' => null,
            // TCK-2739 — rempli par les requêtes de profils ci-dessus ; les quatre suivantes sont
            // paresseuses : jugées à la première capacité demandée, pour tous les couples.
            'roles' => $roles,
            'collaborations' => null,
            'delegations' => null,
            'system_roles' => null,
            'platform' => null,
        ];
        try {
            return $callback();
        } finally {
            self::$amorce = null;
        }
    }

    /**
     * `staff`, `agent`, `owner`, `owner_any` ou `blocked_owner` du couple, tel que {@see self::primed()} l'a jugé ; `null` hors
     * amorce — l'appelant juge alors lui-même.
     */
    public static function amorce(string $kind, int $userId, int $agencyId): ?bool
    {
        $amorce = self::$amorce;
        if ($amorce === null || ! isset($amorce['users'][$userId], $amorce['agencies'][$agencyId])) {
            return null;
        }

        if ($kind === 'owner_any' && $amorce['owner_any'] === null) {
            // Même portée que `BailleurDuBien::est()` : de tout statut, hors profil supprimé.
            $amorce['owner_any'] = OwnerProfile::query()
                ->whereIn('user_id', array_keys($amorce['users']))
                ->whereIn('agency_id', array_keys($amorce['agencies']))
                ->get(['user_id', 'agency_id'])
                ->mapWithKeys(fn ($row) => [$row->user_id.':'.$row->agency_id => true])
                ->all();
            self::$amorce = $amorce;
        }

        if ($kind === 'blocked_owner' && $amorce['blocked_owner'] === null) {
            // Même portée que `User::isBlockedOwnerAt()` : suspendu ou parti (TCK-2753).
            $amorce['blocked_owner'] = OwnerProfile::query()
                ->whereIn('user_id', array_keys($amorce['users']))
                ->whereIn('agency_id', array_keys($amorce['agencies']))
                ->whereIn('status', OwnerProfileStatus::valeursSansEcriture())
                ->get(['user_id', 'agency_id'])
                ->mapWithKeys(fn ($row) => [$row->user_id.':'.$row->agency_id => true])
                ->all();
            self::$amorce = $amorce;
        }

        return isset($amorce[$kind][$userId.':'.$agencyId]);
    }

    /**
     * TCK-2739 — le niveau de plateforme ACTIF de l'utilisateur, tel que l'amorce l'a chargé pour tous
     * ses utilisateurs ; `false` hors amorce (l'appelant relit alors le profil). Même portée que
     * `HasProfiles::activePlatformLevel()` : profil non supprimé, non révoqué.
     */
    public static function niveauPlateformeAmorce(int $userId): PlatformProfileLevel|false|null
    {
        if (self::$amorce === null || ! isset(self::$amorce['users'][$userId])) {
            return false;
        }

        return self::paresseuse('platform', fn (array $amorce): array => PlatformProfile::query()
            ->active()
            ->whereIn('user_id', array_keys($amorce['users']))
            ->get(['user_id', 'level'])
            ->mapWithKeys(fn (PlatformProfile $p): array => [(int) $p->user_id => $p->level])
            ->all())[$userId] ?? null;
    }

    /** La clé `user:agence` du couple s'il est dans l'amorce, `null` sinon : le jugement est alors unitaire. */
    private static function couvert(int $userId, int $agencyId): ?string
    {
        $amorce = self::$amorce;

        return $amorce !== null && isset($amorce['users'][$userId], $amorce['agencies'][$agencyId])
            ? $userId.':'.$agencyId
            : null;
    }

    /**
     * Une sorte paresseuse de l'amorce, chargée à la première demande par `$charger`, qui reçoit
     * l'amorce et rend la table pour TOUS ses couples.
     *
     * @param  Closure(array<string,mixed>): array<mixed>  $charger
     * @return array<mixed>
     */
    private static function paresseuse(string $kind, Closure $charger): array
    {
        if (self::$amorce[$kind] === null) {
            self::$amorce[$kind] = $charger(self::$amorce);
        }

        return self::$amorce[$kind];
    }

    /**
     * TCK-591 (verif-591 B1) — toutes les agences où l'utilisateur est PERSONNEL, au sens de
     * {@see self::isStaffAt()} : la forme SQL du même prédicat, pour borner une liste (tâches,
     * agenda) là où `isStaffAt()` juge une ligne.
     *
     * @return list<int>
     */
    public function staffAgencyIds(User $user): array
    {
        return MemoDeLecture::retenir("agences_du_personnel:{$user->id}", fn (): array => $this->lireLesAgencesDuPersonnel($user));
    }

    /** @return list<int> */
    private function lireLesAgencesDuPersonnel(User $user): array
    {
        $ids = collect();
        foreach ([AgencyRoleBaseType::Agent, AgencyRoleBaseType::AgencyAdmin] as $type) {
            $class = $type->profileClass();
            if ($class !== null) {
                $ids = $ids->merge($user->activeProfileRowsRead(self::RELATIONS[$class])?->pluck('agency_id')
                    ?? $class::query()->where('user_id', $user->id)->active()->pluck('agency_id'));
            }
        }
        $ids = $ids->merge(RoleDelegation::query()
            ->where('user_id', $user->id)
            ->whereIn('role', [AgencyRoleBaseType::Agent->value, AgencyRoleBaseType::AgencyAdmin->value])
            ->enVigueur()
            ->pluck('agency_id'));

        return $ids->filter()->map(fn ($id) => (int) $id)->unique()->values()->all();
    }

    /**
     * TCK-591 (verif-591 M1) — l'utilisateur est-il MEMBRE actif de cette agence : personnel
     * ({@see self::isStaffAt()}) ou bailleur à profil actif. C'est la condition de la clause
     * « auteur » : on garde ce qu'on a ajouté tant qu'on est de l'agence, pas au-delà.
     */
    public function isMemberAt(User $user, int $agencyId): bool
    {
        // P218.06 (TCK-2295) — l'amorce `owner` d'une page ({@see self::primed()}), même portée
        // (`active()`) : la liste des documents juge la règle d'auteur à chaque ligne.
        return $this->isStaffAt($user, $agencyId)
            || (self::amorce('owner', (int) $user->id, $agencyId)
                ?? $user->isOwnerAt($agencyId));
    }

    /**
     * Forme SQL de {@see self::isMemberAt()}.
     *
     * @return list<int>
     */
    public function memberAgencyIds(User $user): array
    {
        return MemoDeLecture::retenir("agences_du_membre:{$user->id}", fn (): array => collect($this->staffAgencyIds($user))
            ->merge($user->activeProfileRowsRead('ownerProfiles')?->pluck('agency_id')
                ?? OwnerProfile::query()->where('user_id', $user->id)->active()->pluck('agency_id'))
            ->filter()->map(fn ($id) => (int) $id)->unique()->values()->all());
    }

    /**
     * P233.03 (TCK-2290, ADR-0031, amendement du 2026-10-25, D2) — les agences dont l'utilisateur est
     * du PERSONNEL PARTI : il y a tenu un profil d'agent ou d'administrateur, de tout statut et
     * supprimé compris (le retrait supprime en douceur), et n'y est plus membre ({@see self::isMemberAt()}).
     *
     * C'est là, et là seulement, qu'une colonne qui nomme aussi un tiers (`requester_id` : le
     * locataire, le client) cesse de valoir. Un profil d'agent en brouillon (`draft`, invitation non
     * acceptée) n'a jamais été tenu. Une délégation n'est pas un profil.
     *
     * @return list<int>
     */
    public function agencesDuPersonnelParti(User $user): array
    {
        $tenues = $this->agencesDuPersonnelTenues($user);
        if ($tenues->isEmpty()) {
            return [];
        }

        return $tenues->diff($this->memberAgencyIds($user))->values()->all();
    }

    /**
     * P293.06 (TCK-3581) — a tenu un profil du PERSONNEL de cette agence et n'y agit plus : suspendu, retiré, ou compte
     * bloqué ({@see User::canOpenSession()}). Resté bailleur, il l'a quitté tout autant ; un auteur qui n'en a jamais
     * été ne l'a pas quitté, et une délégation finie n'est pas un départ.
     */
    public function aQuitteLePersonnel(User $user, int $agencyId): bool
    {
        if ($user->canOpenSession() && $this->isStaffAt($user, $agencyId)) {
            return false;
        }

        return $this->agencesDuPersonnelTenues($user)->contains($agencyId);
    }

    /**
     * Les agences où l'utilisateur a tenu un profil d'agent (hors brouillon) ou d'administrateur, supprimé compris.
     *
     * @return Collection<int, int>
     */
    private function agencesDuPersonnelTenues(User $user): Collection
    {
        return MemoDeLecture::retenir("personnel_tenu:{$user->id}", fn (): Collection => $this->lireLesAgencesTenues($user));
    }

    /** @return Collection<int, int> */
    private function lireLesAgencesTenues(User $user): Collection
    {
        $tenues = collect();
        foreach ([AgencyRoleBaseType::Agent, AgencyRoleBaseType::AgencyAdmin] as $type) {
            $class = $type->profileClass();
            $query = $class::withTrashed()->where('user_id', $user->id);
            if ($type === AgencyRoleBaseType::Agent) {
                $query->where('status', '!=', AgentProfileStatus::Draft->value);
            }
            $tenues = $tenues->merge($query->pluck('agency_id'));
        }

        return $tenues->filter()->map(fn ($id) => (int) $id)->unique();
    }

    /**
     * Le user a-t-il, dans cette agence, un profil ACTIF du type donné dont le
     * rôle accorde la capacité ?
     *
     * ⚠ TCK-587 (ADR-0031 §3) — le filtre `->active()` manquait, alors que les docblocks de
     * {@see self::allows()} et de {@see self::resolveAgencyScoped()} annonçaient déjà « les profils
     * actifs » : un agent `suspended`, un admin `suspended`, un bailleur `blocked` gardaient chaque
     * capacité de leur rôle, et suspendre un membre ne lui retirait rien.
     */
    private function roleAllows(User $user, int $agencyId, AgencyRoleBaseType $type, Capability $capability): bool
    {
        $class = $type->profileClass();
        if ($class === null) {
            return false;
        }

        // TCK-2739 — les `agency_role_id` des profils actifs, chargés par les requêtes mêmes de
        // {@see self::primed()} (même portée, `active()`) ; hors amorce, une requête par type.
        $couple = self::couvert((int) $user->id, $agencyId);
        $roleIds = $couple !== null
            ? (self::$amorce['roles'][$couple.':'.$type->value] ?? [])
            : MemoDeLecture::retenir("roles:{$type->value}:{$user->id}:{$agencyId}", fn () => $user->activeProfileRowsRead(self::RELATIONS[$class])
                ?->filter(fn ($p): bool => (int) $p->agency_id === $agencyId && $p->agency_role_id !== null)->pluck('agency_role_id')
                ?? $class::query()
                    ->where('user_id', $user->id)
                    ->where('agency_id', $agencyId)
                    ->active()
                    ->whereNotNull('agency_role_id')
                    ->pluck('agency_role_id'));

        foreach ($roleIds as $roleId) {
            if ($this->cache->allows((int) $roleId, $capability)) {
                return true;
            }
        }

        return false;
    }
}
