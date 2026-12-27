<?php

namespace App\Services\Payout;

use App\Models\Agency;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Support\SegregationOfDuties;

/**
 * TCK-997 (P50.02, Q1 ; P232.07, porteur 2026-10-25 ; ADR-0036, amendement du 2026-10-25) — LA règle
 * du bénéficiaire d'un reversement dans une agence, écrite une fois. Le reversement
 * (`PayoutService::create`, `PayoutPreparationService::prepare`), le relevé de gérance
 * (`OwnerStatementPolicy::view`), l'avis mensuel (`SendOwnerStatements`) et l'effacement d'un compte
 * (`AccountDeletionService::agenciesOwingPayout`) la lisent tous : pour un même bien, celui à qui le
 * loyer se reverse est celui dont le relevé se lit et à qui l'avis part.
 *
 *  - **Le bailleur** : un profil propriétaire dans l'agence, de TOUT statut — c'est son argent, le
 *    bailleur bloqué le touche (appartenance, TCK-587). Un compte effacé n'a plus de profil : il
 *    n'est plus bénéficiaire, et seul son relevé reste lisible (TCK-2015, `OwnerStatementPolicy`).
 *  - **Le personnel**, pour un bien que l'agence garde en propre (Q1) : un profil ACTIF d'agent ou
 *    d'admin d'agence, ou une délégation en vigueur (`isStaffAt`). Un profil non actif ne confère
 *    rien (ADR-0031 § 3) : les loyers d'un bien gardé par un agent suspendu attendent sa
 *    réactivation, ou un changement de titulaire (TCK-999).
 *
 * TCK-3982 (P342.01) — d'un bien gardé par l'agence dont le titulaire est aussi bailleur, les pièces suivent la règle du
 * PERSONNEL : {@see PiecesGardees}, que la préparation, la création et le relevé lisent pièce par pièce.
 */
final class BeneficiaireDuReversement
{
    public static function est(User $beneficiaire, int $agencyId): bool
    {
        return $beneficiaire->hasProfileAt($agencyId, OwnerProfile::class)
            || app(MembershipCapabilityResolver::class)->isStaffAt($beneficiaire, $agencyId);
    }

    /**
     * P281.05 (TCK-3475 ; ADR-0039, amendement du 2026-12-24, point 2) — les refus de PERSONNE d'un reversement au
     * bailleur, écrits une fois : la préparation les rend comme la création, dans le même ordre et avec les mêmes codes.
     * Un calcul qu'on ne peut pas créer ne se lit pas.
     */
    public static function verifierPour(User $preparateur, User $beneficiaire, Agency $agency): void
    {
        // TCK-528, TCK-587, TCK-997 — le bailleur par APPARTENANCE, le personnel par un profil ACTIF.
        abort_code_unless(self::est($beneficiaire, (int) $agency->id), 403, 'payout.landlord_not_in_agency');

        // ADR-0039 §4 (VERIF-594 m-1) — une agence `individual` ne reverse qu'à son hôte : son argent
        // sort par la chaîne plateforme. Le prestataire de l'hôte passe par `PayoutService::createForBill`.
        abort_code_if(
            $agency->kind?->isIndividual() && ! $beneficiaire->hasProfileAt((int) $agency->id, AgencyAdminProfile::class),
            422,
            'payout.individual_third_party',
        );

        // ADR-0039 §4 — le bénéficiaire ne prépare pas son propre reversement.
        SegregationOfDuties::assertDistinct($preparateur, [$beneficiaire->id], SegregationOfDuties::STEP_PREPARE);
    }
}
