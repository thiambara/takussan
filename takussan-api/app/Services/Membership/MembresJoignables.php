<?php

namespace App\Services\Membership;

use App\Models\Enums\AgencyRoleBaseType;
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

    /** Reste-t-il un administrateur joignable, hors ce membre ? */
    public static function unAutreAdministrateur(int $agencyId, User $membre): bool
    {
        return self::profils(AgencyRoleBaseType::AgencyAdmin, $agencyId)->where('user_id', '!=', $membre->id)->exists();
    }
}
