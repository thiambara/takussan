<?php

namespace App\Services\Agency;

use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;

/**
 * TCK-3726 (ADR-0048, amendement du 2026-12-25, « l'agence qui ferme avec un compte ») — l'agence a-t-elle encore du
 * personnel ACTIF : un profil d'administrateur ou d'agent, au statut `active`. Un bailleur n'en est pas. LA règle que
 * lisent l'effacement d'un compte et les effets d'une agence restée sans personne.
 */
final class PersonnelDeLAgence
{
    /** Du personnel actif, `$sauf` ce compte s'il est donné. */
    public static function reste(int $agence, ?int $sauf = null): bool
    {
        foreach ([AgencyAdminProfile::class, AgentProfile::class] as $classe) {
            $profils = $classe::query()->where('agency_id', $agence)->active();
            if ($profils->when($sauf !== null, fn ($q) => $q->where('user_id', '!=', $sauf))->exists()) {
                return true;
            }
        }

        return false;
    }
}
