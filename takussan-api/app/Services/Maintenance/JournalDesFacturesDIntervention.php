<?php

namespace App\Services\Maintenance;

use App\Models\Enums\ServiceProviderBillStatus;
use App\Models\ServiceProviderBill;
use App\Models\User;

/**
 * TCK-3704 (P314.03) — les lignes d'audit d'une facture d'intervention : qui a changé quoi. L'agence de la ligne vient
 * de la facture (`AuditAgencyResolver`).
 */
final class JournalDesFacturesDIntervention
{
    public const RECHARGE_CHANGED_EVENT = 'service_provider_bill.recharge_changed';

    public const RESUBMITTED_EVENT = 'service_provider_bill.resubmitted';

    public const VALIDATED_EVENT = 'service_provider_bill.validated';

    public const REJECTED_EVENT = 'service_provider_bill.rejected';

    /** TCK-3708 (P314.09) — valider ou rejeter : qui, et sur quels termes. */
    public function decidee(ServiceProviderBill $facture, User $acteur): void
    {
        $facture->status === ServiceProviderBillStatus::Rejected
            ? $this->ecrire($facture, $acteur, self::REJECTED_EVENT, 'Facture d\'intervention rejetée', ['rejection_reason' => $facture->rejection_reason])
            : $this->ecrire($facture, $acteur, self::VALIDATED_EVENT, 'Facture d\'intervention validée', ['rechargeable_to_landlord' => (bool) $facture->rechargeable_to_landlord]);
    }

    public function refacturationModifiee(ServiceProviderBill $facture, User $acteur, bool $avant): void
    {
        $this->ecrire($facture, $acteur, self::RECHARGE_CHANGED_EVENT, 'Refacturation au bailleur modifiée', [
            'old_rechargeable_to_landlord' => $avant,
            'new_rechargeable_to_landlord' => (bool) $facture->rechargeable_to_landlord,
        ]);
    }

    /** TCK-3706 (P314.01) — le motif du rejet quitte la facture au renvoi : il ne reste qu'ici. */
    public function renvoyee(ServiceProviderBill $facture, User $acteur, ?string $motifDuRejet): void
    {
        $this->ecrire($facture, $acteur, self::RESUBMITTED_EVENT, 'Facture d\'intervention renvoyée après un rejet', [
            'rejection_reason' => $motifDuRejet,
        ]);
    }

    /** @param  array<string, mixed>  $proprietes */
    private function ecrire(ServiceProviderBill $facture, User $acteur, string $evenement, string $texte, array $proprietes): void
    {
        activity('ServiceProviderBill')
            ->performedOn($facture)
            ->causedBy($acteur)
            ->event($evenement)
            ->withProperties(['reference' => $facture->reference_number, ...$proprietes])
            ->log($texte);
    }
}
