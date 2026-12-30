<?php

namespace App\Services\Membership;

use App\Models\Agency;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\User;
use App\Services\Agency\AgencyMemberRemovalService;

/**
 * TCK-3705 (P311.02 ; ADR-0031 § 2) — écarter un administrateur (le suspendre, le retirer, le rétrograder) est réservé à
 * un administrateur ACTIF de l'agence, à son administrateur principal ou à la console. Sans cette règle, une capacité
 * d'équipe donnée à un agent lui permet d'écarter tous les administrateurs non principaux.
 *
 * Lue par {@see TeamMemberSuspensionService}, {@see AgencyMemberRemovalService} et {@see ChangementDeRole}. Le droit de
 * faire le geste reste jugé avant, par la policy.
 */
final class AdministrateurReserve
{
    /** @param  string  $code  le refus, dit avec les mots du geste */
    public static function exiger(Agency $agence, User $membre, User $auteur, string $code = 'team.admin_departure_reserved'): void
    {
        abort_code_if(self::estAdministrateur($agence, $membre) && ! self::peutEcarter($agence, $auteur), 403, $code);
    }

    /** Tout statut compte : un administrateur suspendu le redevient à sa réactivation. */
    private static function estAdministrateur(Agency $agence, User $membre): bool
    {
        return AgencyAdminProfile::query()->where('user_id', $membre->id)->where('agency_id', $agence->id)->exists();
    }

    private static function peutEcarter(Agency $agence, User $auteur): bool
    {
        return $auteur->agitEnConsole()
            || ($agence->primary_admin_id !== null && (int) $agence->primary_admin_id === (int) $auteur->id)
            || $auteur->isAgencyAdminAt((int) $agence->id);
    }
}
