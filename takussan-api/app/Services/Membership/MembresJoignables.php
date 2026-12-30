<?php

namespace App\Services\Membership;

use App\Models\Agency;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

/**
 * TCK-3719 (P313.01 ; ADR-0031, amendement du 2026-12-25, point 6) — LA définition d'un membre qui peut encore agir :
 * profil actif dans l'agence, et compte qui peut ouvrir une session ({@see User::canOpenSession()}). Un administrateur
 * suspendu, ou bloqué par la plateforme, ne compte pas parmi ceux qui restent.
 */
final class MembresJoignables
{
    /** @return Builder<AgentProfile>|Builder<AgencyAdminProfile>|Builder<OwnerProfile> */
    public static function profils(AgencyRoleBaseType $type, int $agencyId): Builder
    {
        return $type->profileClass()::query()
            ->where('agency_id', $agencyId)
            ->active()
            ->whereHas('user', static fn (Builder $compte) => $compte->quiPeutOuvrirUneSession());
    }

    /**
     * Reste-t-il un administrateur joignable, hors ce membre ? TCK-4090 (P313.04) — pas celui qui a demandé l'effacement de son
     * compte : à l'échéance, l'agence n'aurait plus personne.
     */
    public static function unAutreAdministrateur(int $agencyId, User $membre): bool
    {
        return self::profils(AgencyRoleBaseType::AgencyAdmin, $agencyId)->where('user_id', '!=', $membre->id)
            ->whereHas('user', static fn (Builder $compte) => $compte->whereNull('deletion_requested_at'))->exists();
    }

    /**
     * Ceux dont le rôle porte `team.assign_role`. Lu en base et non dans le cache, qu'un autre enregistrement ne purge
     * qu'après son commit.
     *
     * @return Builder<AgentProfile>|Builder<AgencyAdminProfile>|Builder<OwnerProfile>
     */
    public static function gestionnairesDesRoles(AgencyRoleBaseType $type, int $agencyId): Builder
    {
        return self::profils($type, $agencyId)
            ->whereHas('agencyRole.capabilities', static fn (Builder $q) => $q->where('capability', Capability::TeamAssignRole->value));
    }

    /**
     * TCK-3727 (P313.08) — le retrait, la suspension et la rétrogradation refusent le dernier membre qui gère les rôles.
     * L'administrateur principal joignable change un rôle sans la capacité (`AgencyPolicy::changeMemberRole`) : l'agence
     * garde alors une issue. À appeler sous le verrou de l'agence, avant l'écriture.
     */
    public static function refuserLeDernierGestionnaire(Agency $agence, User $membre): void
    {
        $gere = static fn (string $operateur): bool => collect(AgencyRoleBaseType::assignableTypes())
            ->contains(static fn (AgencyRoleBaseType $type): bool => self::gestionnairesDesRoles($type, (int) $agence->id)
                ->where('user_id', $operateur, $membre->id)->exists());

        abort_code_if(
            $gere('=') && ! $gere('!=') && $agence->primaryAdmin?->canOpenSession() !== true,
            422,
            'team.last_role_manager',
        );
    }
}
