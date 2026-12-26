<?php

namespace App\Services\Lease;

use App\Models\Enums\LeaseType;
use App\Models\Lease;
use App\Models\User;
use App\Services\Property\BailleurDuBien;

/**
 * TCK-3902 (P334.01) — à quel titre une personne agit sur la rupture d'un bail : le locataire, le bailleur, ou
 * l'agence. Une seule lecture pour la policy, l'avis et le bandeau. `requested_by_role`, envoyé par l'appelant, n'en
 * est pas la source : c'est le compte de l'auteur, comparé aux parties du bail.
 */
final class PartieDeLaRupture
{
    public const LOCATAIRE = 'tenant';

    public const BAILLEUR = 'landlord';

    public const AGENCE = 'agency';

    /** La partie qui a demandé la rupture en cours, ou `null` si la ligne ne dit pas qui. */
    public static function demandeur(Lease $bail): ?string
    {
        return $bail->early_termination_requested_by === null
            ? null
            : self::de($bail, User::withTrashed()->find($bail->early_termination_requested_by));
    }

    public static function de(Lease $bail, ?User $auteur): ?string
    {
        if ($auteur === null) {
            return null;
        }
        // Une fiche de client supprimée reste celle du locataire : son congé ne devient pas celui de l'agence.
        $locataire = $bail->tenant ?? $bail->tenant()->withTrashed()->first();
        // Un acheteur ne rompt pas sa vente (ADR-0151 § 5) : la demande vient alors d'un autre titre.
        if ($bail->type !== LeaseType::Sale && $locataire?->user_id !== null && (int) $locataire->user_id === (int) $auteur->id) {
            return self::LOCATAIRE;
        }

        // Sans agence, il ne reste que le côté du bailleur : le bailleur d'avant compris.
        return $bail->agency_id === null || BailleurDuBien::est($auteur, $bail->landlord_id, $bail->agency_id, $bail)
            ? self::BAILLEUR
            : self::AGENCE;
    }
}
