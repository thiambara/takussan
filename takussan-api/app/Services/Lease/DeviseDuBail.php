<?php

namespace App\Services\Lease;

use App\Models\Agency;
use App\Models\Enums\Currency;
use App\Models\Lease;
use App\Models\Property;

/**
 * TCK-3238 (P268.03) — une agence travaille dans une seule devise : un bail est dans celle de son agence,
 * ou dans celle du bien quand il n'a pas d'agence. La seule règle, lue par la création, l'aperçu du
 * contrat, le préremplissage et la modification.
 */
final class DeviseDuBail
{
    public static function attendue(?int $agencyId, ?Property $property): Currency
    {
        $source = $agencyId !== null
            ? Agency::query()->whereKey($agencyId)->first(['id', 'currency'])?->currency
            : $property?->currency;

        return $source instanceof Currency ? $source : Currency::default();
    }

    /** La devise d'un bail à créer ; 422 si l'appelant en nomme une autre, en code (requête) ou en enum (service). */
    public static function aLaCreation(Currency|string|null $demandee, ?int $agencyId, Property $property): Currency
    {
        $demandee = $demandee instanceof Currency ? $demandee->value : $demandee;
        $attendue = self::attendue($agencyId, $property);
        abort_code_if($demandee !== null && $demandee !== $attendue->value, 422, 'lease.currency_mismatch');

        return $attendue;
    }

    /**
     * À la modification, la devise ne se réécrit jamais ; en nommer une autre que celle du bail et que
     * celle attendue est refusé. Un bail d'avant la règle, resté dans une autre devise, se modifie donc
     * tant qu'on ne touche pas à celle-ci.
     */
    public static function aLaModification(?string $demandee, Lease $lease): void
    {
        if ($demandee === null || $demandee === $lease->currency?->value) {
            return;
        }
        $attendue = self::attendue($lease->agency_id !== null ? (int) $lease->agency_id : null, $lease->property);
        abort_code_if($demandee !== $attendue->value, 422, 'lease.currency_mismatch');
    }
}
