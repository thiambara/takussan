<?php

namespace App\Services\Membership;

use App\Exceptions\ApiError;
use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * TCK-3507 (P291.05 ; ADR-0031, amendement du 2026-12-24, point 4) — on n'accorde que ce qu'on tient, et jamais à
 * soi-même. LA règle des voies qui accordent des capacités par un rôle : capacités d'un rôle, copie d'un rôle,
 * affectation d'un rôle à un membre (rôle personnalisé, ou rôle système par les routes de changement de rôle).
 *
 *  · Seules les capacités AJOUTÉES se jugent : retirer ou laisser une capacité qu'on ne tient pas reste possible.
 *  · « Tenir » se lit sans les délégations ({@see MembershipCapabilityResolver::allowsDirectly()}) : une capacité
 *    empruntée finit avec sa délégation, celle qu'on accorde reste.
 *  · L'administrateur principal est excepté.
 *
 * Le droit de faire le geste reste jugé avant, par `AgencyRolePolicy` et `AgencyPolicy::changeMemberRole`.
 */
final class OctroiDeRole
{
    public function __construct(
        private readonly MembershipCapabilityResolver $resolver,
        private readonly AgencySystemRoleSeeder $rolesSysteme,
    ) {}

    /**
     * @param  iterable<Capability|string>  $ajoutees
     *
     * @throws ApiError 403 `agency_role.capability_not_held`, avec les capacités en cause
     */
    public function exigerTenues(User $auteur, Agency $agence, iterable $ajoutees): void
    {
        if ($this->estPrincipal($auteur, $agence)) {
            return;
        }

        $manquantes = collect($ajoutees)
            ->map(static fn (Capability|string $c): Capability => $c instanceof Capability ? $c : Capability::from($c))
            ->reject(fn (Capability $c): bool => $this->resolver->allowsDirectly($auteur, $c, $agence))
            ->map(static fn (Capability $c): string => $c->value)
            ->sort()->values()->all();

        if ($manquantes !== []) {
            throw new ApiError(403, 'agency_role.capability_not_held', ['capabilities' => $manquantes]);
        }
    }

    /** Ni les capacités, ni le nom du rôle qu'on porte soi-même. */
    public function refuserSonPropreRole(User $auteur, AgencyRole $role): void
    {
        abort_code_if($this->sonRoleEstVerrouille($auteur, $role), 403, 'agency_role.own_role');
    }

    public function sonRoleEstVerrouille(User $auteur, AgencyRole $role): bool
    {
        return in_array((int) $role->id, $this->rolesVerrouilles($auteur, (int) $role->agency_id), true);
    }

    /**
     * Les rôles de l'agence que l'auteur porte, donc ne modifie pas ; aucun pour l'administrateur principal. Tout
     * statut de profil compte : un profil suspendu qui revient rendrait ce qu'on s'y serait accordé.
     *
     * @return list<int>
     */
    public function rolesVerrouilles(User $auteur, int $agencyId): array
    {
        $agence = Agency::query()->find($agencyId);
        if ($agence === null || $this->estPrincipal($auteur, $agence)) {
            return [];
        }

        $collaborations = ServiceProviderAgencyCollaboration::query()
            ->whereHas('serviceProviderProfile', static fn (Builder $q) => $q->where('user_id', $auteur->id));

        return collect(AgencyRoleBaseType::assignableTypes())
            ->map(static fn (AgencyRoleBaseType $type): Builder => $type->profileClass()::query()->where('user_id', $auteur->id))
            ->push($collaborations)
            ->flatMap(static fn (Builder $porteurs) => $porteurs->where('agency_id', $agencyId)->pluck('agency_role_id'))
            ->filter()->map(static fn ($id): int => (int) $id)->unique()->values()->all();
    }

    /** @param  int|null  $titulaire  le compte du profil affecté */
    public function refuserSaPropreAffectation(User $auteur, Agency $agence, ?int $titulaire): void
    {
        abort_code_if($titulaire === $auteur->id && ! $this->estPrincipal($auteur, $agence), 403, 'agency_role.own_assignment');
    }

    /** Affecter `$role` à un profil : ce que le profil y gagne sur son rôle en place. */
    public function exigerPourLAffectation(User $auteur, AgencyRole $role, ?AgencyRole $enPlace): void
    {
        $this->exigerTenues($auteur, $role->agency, self::gain($role, collect([$enPlace])));
    }

    /**
     * Changer le rôle SYSTÈME d'un membre (agent, administrateur, bailleur) : le profil visé garde son rôle s'il existe,
     * reçoit sinon le rôle système de son type ({@see ProfileMaterializer}). Le gain se compte sur les profils que le
     * membre a dans l'agence.
     */
    public function exigerPourLeRoleSysteme(User $auteur, Agency $agence, User $membre, string $role): void
    {
        $this->refuserSaPropreAffectation($auteur, $agence, (int) $membre->id);

        $enPlace = collect(AgencyRoleBaseType::assignableTypes())->mapWithKeys(static fn (AgencyRoleBaseType $type): array => [
            $type->value => $type->profileClass()::query()
                ->where('user_id', $membre->id)->where('agency_id', $agence->id)->first()?->agencyRole,
        ]);
        $type = AgencyRoleBaseType::from($role);
        $vise = $enPlace->get($type->value) ?? $this->rolesSysteme->systemRoleFor((int) $agence->id, $type);

        $this->exigerTenues($auteur, $agence, self::gain($vise, $enPlace));
    }

    /**
     * @param  Collection<array-key, AgencyRole|null>  $enPlace
     * @return Collection<int, Capability>
     */
    private static function gain(AgencyRole $vise, Collection $enPlace): Collection
    {
        $tenues = $enPlace->filter()->flatMap(static fn (AgencyRole $r) => $r->capabilityEnums());

        return $vise->capabilityEnums()->reject(static fn (Capability $c): bool => $tenues->contains($c));
    }

    private function estPrincipal(User $auteur, Agency $agence): bool
    {
        return $agence->primary_admin_id !== null && (int) $agence->primary_admin_id === (int) $auteur->id;
    }
}
