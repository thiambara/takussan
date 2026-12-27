<?php

namespace App\Services\Maintenance;

use App\Models\MaintenanceRequest;
use App\Models\Profiles\OwnerProfile;
use App\Services\Payout\PayoutCalculator;
use App\Services\Property\BailleurDuBien;

/**
 * TCK-592 — ADR-0037 : le plafond de travaux du bailleur, lu en un seul endroit.
 *
 * Au-delà du plafond, l'accord de l'équipe ne vaut pas accord du bailleur. Il s'appliquait au devis
 * (`awaiting_owner`) ; `actual_cost` le contournait (verif-592, M1) : un devis de 40 000 approuvé
 * par l'agent sous un plafond de 50 000, puis un coût réel de 750 000 déclaré sans que le bailleur
 * ait rien dit. TCK-594 (facture) lit ce chiffre.
 */
class OwnerApprovalThreshold
{
    /**
     * verif-592 passe 3 (N9) — le coût réel que le bailleur a inscrit LUI-MÊME : son accord à ce
     * montant, que le rejugement de la fin des travaux doit reconnaître. Effacé avec le devis
     * quand le prestataire change.
     */
    public const OWNER_AGREED_COST = 'owner_agreed_actual_cost';

    /** Le plafond du couple (bailleur du bien, agence du bien). Nul : pas d'accord requis, comme sur un bien gardé par l'agence. */
    public function of(MaintenanceRequest $mr): ?string
    {
        $property = $mr->bienSuivi();
        if ($property === null || $property->agency_id === null || $property->user_id === null
            || BailleurDuBien::gardeParLAgence($property)) {
            return null;
        }

        $threshold = OwnerProfile::query()
            ->where('user_id', $property->user_id)
            ->where('agency_id', $property->agency_id)
            ->value('works_approval_threshold');

        return $threshold === null ? null : (string) $threshold;
    }

    public function isLandlord(MaintenanceRequest $mr, int $userId): bool
    {
        $property = $mr->bienSuivi();

        return $property !== null && (int) $property->user_id === $userId;
    }

    /** Le montant dépasse-t-il strictement le plafond ? Égal au plafond : non ; dans une autre devise : oui. */
    public function exceeds(MaintenanceRequest $mr, mixed $amount): bool
    {
        $threshold = $this->of($mr);

        return $threshold !== null && $amount !== null
            && (! $this->comparable($mr) || bccomp((string) $amount, $threshold, 2) === 1);
    }

    /**
     * TCK-4065 — le plafond est dans la devise de l'agence : un montant dans une autre ne s'y compare pas (9 000 € passaient
     * sous 50 000 F), et l'accord du bailleur est demandé, comme pour l'approbation d'un reversement (`PayoutApprovalRule`).
     */
    public function comparable(MaintenanceRequest $mr): bool
    {
        $agency = $mr->bienSuivi()?->agency;

        return $agency === null || CurrencyUnit::of($mr) === PayoutCalculator::agencyCurrency($agency);
    }

    /**
     * `actual_cost` écrit par un autre que le bailleur : refusé (422 codé) s'il dépasse le plafond
     * ET ce que le bailleur a lui-même approuvé. Le bailleur l'écrit, comme il tranche un devis au-delà
     * du plafond — c'est son accord qui s'applique.
     */
    public function assertActualCostAgreed(MaintenanceRequest $mr, mixed $amount, int $actorId): void
    {
        $ownerCost = data_get($mr->metadata, self::OWNER_AGREED_COST);

        if ($amount === null || $this->isLandlord($mr, $actorId) || ! $this->exceeds($mr, $amount)) {
            return;
        }

        // verif-592 passe 3 (N8) — une DÉCISION du bailleur n'est pas un accord : son refus pose
        // aussi `quote_decision_by_id`, et valait accord pour le montant même qu'il avait refusé.
        $agreedByOwner = $mr->quote_amount !== null
            && $mr->quote_decision_at !== null
            && $mr->quote_rejection_reason === null
            && $mr->quote_decision_by_id !== null
            && $this->isLandlord($mr, (int) $mr->quote_decision_by_id)
            && bccomp((string) $amount, (string) $mr->quote_amount, 2) <= 0;
        $agreedByOwner = $agreedByOwner
            || ($ownerCost !== null && bccomp((string) $amount, (string) $ownerCost, 2) <= 0);

        abort_code_unless($agreedByOwner, 422, 'maintenance.actual_cost_needs_owner');
    }

    /**
     * verif-592 passe 4 (N11) — la trace s'efface quand le coût est retiré ou que le prestataire
     * change : un coût retiré n'est plus un accord, et l'accord donné pour A ne couvre pas B.
     * À sauver par l'appelant.
     */
    public function forgetOwnerCost(MaintenanceRequest $mr): void
    {
        $metadata = $mr->metadata ?? [];
        if (! array_key_exists(self::OWNER_AGREED_COST, $metadata)) {
            return;
        }

        unset($metadata[self::OWNER_AGREED_COST]);
        $mr->metadata = $metadata;
    }

    /** Le bailleur qui inscrit le coût réel l'accorde : tracé sur la demande, à sauver par l'appelant. */
    public function recordOwnerCost(MaintenanceRequest $mr, string $amount, int $actorId): void
    {
        if (! $this->isLandlord($mr, $actorId)) {
            return;
        }

        $metadata = $mr->metadata ?? [];
        $metadata[self::OWNER_AGREED_COST] = $amount;
        $mr->metadata = $metadata;
    }
}
