<?php

namespace App\Services\Membership;

use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\AgencyRoleCapability;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\User;
use App\Support\AgencyKindGuard;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * TCK-279 — règles métier des rôles d'agence. Le contrôleur reste mince
 * (convention `takussan-api/CLAUDE.md`) ; tout ce qui peut casser une
 * autorisation vit ici.
 *
 * TCK-3507 (P291.05) — `$auteur` est le membre qui fait le geste : ce qu'il accorde est borné à ce qu'il tient
 * ({@see OctroiDeRole}). Les contrôleurs le passent toujours ; `null` est une écriture sans auteur (commande, décor).
 */
class AgencyRoleService
{
    public function __construct(
        private readonly AgencyRoleCapabilityCache $cache,
        private readonly OctroiDeRole $octroi,
    ) {}

    /**
     * Crée un rôle personnalisé, éventuellement par clonage d'un rôle de la
     * même agence et du même `base_profile_type`.
     *
     * Le clone est une **copie**, pas un lien : la spec exclut tout héritage
     * rétroactif vers le rôle source.
     *
     * @param  array<string,mixed>  $data
     */
    public function create(Agency $agency, array $data, ?User $auteur = null): AgencyRole
    {
        // TCK-454 — REFUS PLAT sur une agence `individual` : tout rôle produit
        // par cette méthode est personnalisé PAR CONSTRUCTION (`is_system` y est
        // écrit en dur à `false` plus bas), et `features.md:293` refuse les rôles
        // personnalisés aux agences individuelles.
        //
        // Le garde vit dans le SERVICE et non dans les contrôleurs : `create()`
        // et `assign()` n'ont que deux appelants, tous deux des contrôleurs, et
        // la règle survit ainsi à l'ajout d'une troisième route — ce qui n'est
        // pas hypothétique, TCK-392 a dû éprouver deux routes menant à la même
        // méthode. `StoreAgencyRoleRequest::authorize()` ne pouvait pas la
        // porter : TCK-305 a posé qu'elle n'est qu'une délégation à la policy,
        // et `AgencyPolicy@update` ne juge pas le `kind`.
        //
        // ⚠ `AgencySystemRoleSeeder` n'entre PAS par ici : il écrit ses rôles
        // système directement et ne passe que par `replaceCapabilities()`. Le
        // garde ne l'atteint donc pas — vérifié par exécution
        // (`AgencyIndividualCustomRolesTest::test_le_seeder_de_roles_systeme_reste_operant…`),
        // et pas déduit de la lecture.
        AgencyKindGuard::ensureCustomRolesAllowed($agency);

        $type = AgencyRoleBaseType::from((string) $data['base_profile_type']);
        $source = null;

        if (! empty($data['clone_from'])) {
            $source = AgencyRole::query()
                ->where('agency_id', $agency->id)
                ->findOrFail((int) $data['clone_from']);

            if ($source->base_profile_type !== $type) {
                throw ValidationException::withMessages([
                    'clone_from' => __('errors.agency_role.clone_type_mismatch'),
                ]);
            }

            if (! $source->is_clonable) {
                throw ValidationException::withMessages([
                    'clone_from' => __('errors.agency_role.not_clonable'),
                ]);
            }

            if ($auteur !== null) {
                $this->octroi->exigerTenues($auteur, $agency, $source->capabilityEnums());
            }
        }

        return DB::transaction(function () use ($agency, $data, $type, $source): AgencyRole {
            $role = AgencyRole::query()->create([
                'agency_id' => $agency->id,
                'name' => $data['name'],
                'base_profile_type' => $type->value,
                'description' => $data['description'] ?? null,
                'is_system' => false,
                'is_clonable' => true,
            ]);

            $capabilities = [];
            if ($source !== null) {
                $capabilities = $this->syncCapabilities($role, $source->capabilityEnums()->all())['added'];
            }

            // TCK-601 — la création s'écrit ici, avec ce que le clone a copié : le `created` du
            // modèle est désactivé (`AgencyRole::$doNotRecordEvents`), il dirait moins.
            activity(class_basename(AgencyRole::class))
                ->performedOn($role)
                ->event('role_created')
                ->withProperties([
                    'name' => $role->name,
                    'base_profile_type' => $type->value,
                    'clone_from' => $source?->id,
                    'capabilities' => $capabilities,
                ])
                ->log('role_created');

            return $role->fresh();
        });
    }

    /**
     * AC6 — remplace l'ENSEMBLE des capacités du rôle. Un `sync`, pas un
     * `attach` : une capacité absente de la liste est retirée.
     *
     * @param  array<int,Capability>  $capabilities
     */
    public function replaceCapabilities(AgencyRole $role, array $capabilities, ?User $auteur = null): AgencyRole
    {
        return $this->ecrireEtJournaliser($role, $capabilities, null, $auteur);
    }

    /**
     * P330.07 (ADR-0153) — ajoute et retire, sans toucher au reste : une capacité qu'un autre vient de retirer ne revient
     * que si elle est dans `$ajouts`.
     *
     * @param  array<int,Capability>  $ajouts
     * @param  array<int,Capability>  $retraits
     */
    public function changeCapabilities(AgencyRole $role, array $ajouts, array $retraits, ?User $auteur = null): AgencyRole
    {
        return $this->ecrireEtJournaliser($role, $ajouts, $retraits, $auteur);
    }

    /**
     * @param  array<int,Capability>  $capabilities
     * @param  array<int,Capability>|null  $retraits
     */
    private function ecrireEtJournaliser(AgencyRole $role, array $capabilities, ?array $retraits, ?User $auteur): AgencyRole
    {
        if ($auteur !== null) {
            $this->octroi->refuserSonPropreRole($auteur, $role);
        }
        $diff = $this->syncCapabilities($role, $capabilities, $auteur, $retraits);

        // TCK-601 — les lignes de capacités changent sans événement de modèle : le journal s'écrit
        // ici, avec la différence exacte. Un remplacement identique n'écrit rien.
        if ($diff['added'] !== [] || $diff['removed'] !== []) {
            activity(class_basename(AgencyRole::class))
                ->performedOn($role)
                ->event('role_capabilities_changed')
                ->withProperties($diff)
                ->log('role_capabilities_changed');
        }

        return $role->fresh(['capabilities']);
    }

    /**
     * @param  array<int,Capability>  $capabilities  l'ensemble voulu ; avec `$retraits`, les seules capacités à ajouter
     * @param  array<int,Capability>|null  $retraits  `null` : tout ce qui n'est pas dans `$capabilities` se retire
     * @return array{added: list<string>, removed: list<string>}
     */
    private function syncCapabilities(AgencyRole $role, array $capabilities, ?User $auteur = null, ?array $retraits = null): array
    {
        // Backstop de l'invariant « ces capacités restent à la plateforme ».
        // `SyncCapabilitiesRequest` le refuse déjà en 422 sur le chemin HTTP ;
        // ici il couvre AUSSI le clonage et tout appel interne futur — c'est
        // le seul point que les deux traversent. Une autorisation ne se garde
        // pas dans une seule couche.
        $reserved = collect($capabilities)
            ->filter(static fn (Capability $c): bool => $c->isPlatformReserved())
            ->map(static fn (Capability $c): string => $c->value)
            ->values();

        if ($reserved->isNotEmpty()) {
            throw ValidationException::withMessages([
                'capabilities' => __('errors.agency_role.platform_capability', [
                    'capabilities' => $reserved->implode(', '),
                ]),
            ]);
        }

        $valeurs = static fn (array $liste): Collection => collect($liste)
            ->map(static fn (Capability $c): string => $c->value)
            ->unique()
            ->values();
        $demandees = $valeurs($capabilities);
        $retirees = $retraits === null ? null : $valeurs($retraits);
        // TCK-3437 (P291.02) — un rôle d'admin écrit sans `team.assign_role` peut laisser l'agence sans
        // personne qui attribue les rôles : la même règle que la réaffectation (AC10).
        $dropsControl = $role->base_profile_type === AgencyRoleBaseType::AgencyAdmin
            && ($retirees === null
                ? ! $demandees->contains(Capability::TeamAssignRole->value)
                : $retirees->contains(Capability::TeamAssignRole->value));
        [$before, $values] = DB::transaction(function () use ($role, $demandees, $retirees, $dropsControl, $auteur): array {
            // L'agence avant le rôle : deux admins qui dégradent chacun LEUR rôle ne partagent pas la
            // ligne du rôle, et se compteraient l'un l'autre comme restants.
            if ($dropsControl) {
                Agency::query()->whereKey($role->agency_id)->lockForUpdate()->firstOrFail();
            }

            // TCK-1492 (P92.07) — le rôle verrouillé d'abord : deux enregistrements simultanés
            // supprimaient chacun puis inséraient, et le second heurtait `arc_role_capability_unique`
            // en 500. L'état d'avant se lit sous le verrou, et la différence s'y applique (P330.07).
            AgencyRole::query()->whereKey($role->getKey())->lockForUpdate()->firstOrFail();

            $before = AgencyRoleCapability::query()->where('agency_role_id', $role->id)->pluck('capability')
                ->map(static fn ($c): string => $c instanceof Capability ? $c->value : (string) $c);

            $values = $retirees === null ? $demandees : $before->merge($demandees)->diff($retirees)->unique()->values();

            // Sous le verrou : une capacité qu'un autre vient de retirer ne se remet pas comme « déjà là ».
            if ($auteur !== null) {
                $this->octroi->exigerTenues($auteur, $role->agency, $values->diff($before));
            }

            if ($dropsControl && $before->contains(Capability::TeamAssignRole->value)) {
                $this->assertRoleNotCarriedByLastAdmins($role);
            }

            AgencyRoleCapability::query()->where('agency_role_id', $role->id)->delete();

            $now = now();
            $rows = $values->map(static fn (string $v): array => [
                'agency_role_id' => $role->id,
                'capability' => $v,
                'created_at' => $now,
                'updated_at' => $now,
            ])->all();

            if ($rows !== []) {
                AgencyRoleCapability::query()->insert($rows);
            }

            return [$before, $values];
        });

        // Invalidation synchrone : la spec §52 exige que l'édition prenne
        // effet immédiatement pour tous les profils attachés. Le hook
        // `saved` du modèle ne se déclenche pas ici — on n'a touché que le
        // pivot — donc on purge explicitement.
        $this->cache->forget((int) $role->id);

        return [
            'added' => $values->diff($before)->sort()->values()->all(),
            'removed' => $before->diff($values)->sort()->values()->all(),
        ];
    }

    /**
     * AC5 — suppression refusée si le rôle est encore porté. Retourne la
     * liste des porteurs en cause pour que l'appelant compose son 409.
     *
     * TCK-315 (ADR-0016) : pour un rôle `service_provider`, le porteur est
     * une COLLABORATION, qui n'a pas de `user_id` — on le prend sur son
     * profil. Sans cela le 409 nommerait des porteurs sans utilisateur, et
     * l'UI ne saurait pas qui détacher.
     *
     * @return array<int,array<string,mixed>>
     */
    public function blockingProfiles(AgencyRole $role): array
    {
        return $role->attachedProfiles()
            ->map(static fn (Model $holder): array => [
                'id' => $holder->getKey(),
                'type' => $role->base_profile_type instanceof AgencyRoleBaseType
                    ? $role->base_profile_type->value
                    : (string) $role->base_profile_type,
                'user_id' => $holder instanceof ServiceProviderAgencyCollaboration
                    ? $holder->serviceProviderProfile?->user_id
                    : $holder->user_id,
                'display_name' => $holder->display_name ?? null,
            ])
            ->all();
    }

    /**
     * AC7 + AC10 — réaffecte un profil à un autre rôle de la même agence.
     *
     * @throws ValidationException
     */
    public function assign(Model $profile, AgencyRole $role, ?User $auteur = null): Model
    {
        if ((int) $profile->agency_id !== (int) $role->agency_id) {
            throw ValidationException::withMessages([
                'agency_role_id' => __('errors.agency_role.other_agency'),
            ]);
        }

        if ($auteur !== null) {
            $this->octroi->refuserSaPropreAffectation($auteur, $role->agency, $profile->user_id !== null ? (int) $profile->user_id : null);
        }

        $expected = $profile::agencyRoleBaseType();
        if ($role->base_profile_type !== $expected) {
            throw ValidationException::withMessages([
                'agency_role_id' => __('errors.agency_role.profile_type_mismatch'),
            ]);
        }

        // TCK-454 — l'assignation est gardée SOUS CONDITION, et la condition
        // est tout le ticket : une agence `individual` A un rôle — son rôle
        // SYSTÈME, celui que porte son unique `agency_admin` et que pose
        // `AgencySystemRoleSeeder`. Ce que `features.md:293` lui refuse, ce
        // sont les rôles PERSONNALISÉS.
        //
        // Un refus plat ici fermerait donc le seul rôle légitime de ces
        // agences : *une garde qui rend vert en fermant aussi ce qui devait
        // rester ouvert n'est pas une garde, c'est une panne qui a l'air d'un
        // correctif.* D'où le témoin « rôle système sur agence individuelle →
        // succès » dans les tests, sans lequel un refus global cocherait les
        // mêmes critères.
        if (! $role->is_system) {
            $agency = $role->agency;
            if ($agency !== null) {
                AgencyKindGuard::ensureCustomRolesAllowed($agency);
            }
        }

        if ($auteur !== null) {
            $this->octroi->exigerPourLAffectation($auteur, $role, $profile->agencyRole);
        }

        DB::transaction(function () use ($profile, $role): void {
            // TCK-3669 (P313.09) — l'agence d'abord, comme `replaceCapabilities()` : deux admins qui s'affectent
            // l'un l'autre à un rôle sans `team.assign_role` se compteraient chacun comme restant.
            if ($profile instanceof AgencyAdminProfile) {
                Agency::query()->whereKey($profile->agency_id)->lockForUpdate()->firstOrFail();
            }

            $this->assertNotLastAdminLosingControl($profile, $role);

            $previous = $profile->agency_role_id;
            $profile->agency_role_id = $role->id;
            // TCK-601 — l'affectation s'écrit `role_assigned`, avec les deux rôles : le `updated` du
            // profil dirait la même chose, moins bien, et deux fois.
            // (Une collaboration de prestataire n'est pas journalisée par modèle : `method_exists`.)
            $audited = method_exists($profile, 'disableLogging');
            $audited ? $profile->disableLogging()->save() : $profile->save();
            if ($audited) {
                $profile->enableLogging();
            }

            if ((int) $previous !== (int) $role->id) {
                activity(class_basename($profile))
                    ->performedOn($profile)
                    ->event('role_assigned')
                    ->withProperties(['from_role_id' => $previous, 'to_role_id' => $role->id, 'role' => $role->name])
                    ->log('role_assigned');
            }
        });

        return $profile->fresh(['agencyRole']);
    }

    /**
     * AC10 — règle « last admin ». Un `AgencyAdminProfile` qui est le
     * DERNIER de son agence à pouvoir assigner les rôles ne peut pas se
     * réaffecter à un rôle qui lui retire `team.assign_role` : personne ne
     * pourrait plus jamais l'en sortir depuis l'API.
     *
     * On compte les administrateurs qui gardent la capacité APRÈS la
     * bascule, pas avant — un compte pris avant se tromperait exactement
     * dans le seul cas qui compte.
     *
     * @throws ValidationException
     */
    private function assertNotLastAdminLosingControl(Model $profile, AgencyRole $target): void
    {
        if (! $profile instanceof AgencyAdminProfile) {
            return;
        }

        // En base et non dans le cache, comme `adminsInControl()`.
        if ($target->capabilities()->where('capability', Capability::TeamAssignRole->value)->exists()) {
            return;
        }

        if ($this->adminsInControl((int) $profile->agency_id)->whereKeyNot($profile->id)->doesntExist()) {
            throw ValidationException::withMessages([
                'agency_role_id' => __('errors.agency_role.last_administrator'),
            ]);
        }
    }

    /**
     * TCK-3437 (P291.02) — l'autre voie de la même règle : retirer `team.assign_role` à un rôle la
     * retire d'un coup à tous ses porteurs. Il faut donc un admin qui la tienne par un AUTRE rôle. Un
     * rôle que personne ne porte n'enferme personne.
     *
     * @throws ValidationException
     */
    private function assertRoleNotCarriedByLastAdmins(AgencyRole $role): void
    {
        $carried = AgencyAdminProfile::query()->where('agency_role_id', $role->id)->exists();

        if ($carried && $this->adminsInControl((int) $role->agency_id)->where('agency_role_id', '!=', $role->id)->doesntExist()) {
            throw ValidationException::withMessages([
                'capabilities' => __('errors.agency_role.last_administrator'),
            ]);
        }
    }

    /**
     * Les admins joignables de l'agence ({@see MembresJoignables}, TCK-3721) dont le rôle porte
     * `team.assign_role` : LA définition de qui « garde la main », pour les deux voies.
     *
     * @return Builder<AgencyAdminProfile>
     */
    private function adminsInControl(int $agencyId): Builder
    {
        return MembresJoignables::gestionnairesDesRoles(AgencyRoleBaseType::AgencyAdmin, $agencyId);
    }
}
