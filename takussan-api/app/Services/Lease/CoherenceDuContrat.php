<?php

namespace App\Services\Lease;

use App\Models\Customer;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Guarantor;
use App\Models\Lease;
use Carbon\CarbonInterface;
use Illuminate\Support\Str;

/**
 * TCK-4092 (P392.01, P392.03) — ce que deux lignes du contrat ne peuvent pas dire ensemble : « Location saisonnière » et « Fin :
 * indéterminée », la même personne des deux côtés, ou garante d'elle-même. Jugé à la saisie, puis avant que le contrat se fige :
 * un brouillon d'avant cette règle s'arrête là, tant qu'il se corrige.
 */
final class CoherenceDuContrat
{
    public static function saisonnierSansFin(LeaseType|string|null $type, CarbonInterface|string|null $fin): bool
    {
        return ($type instanceof LeaseType ? $type : LeaseType::tryFrom((string) $type)) === LeaseType::SeasonalRent && blank($fin);
    }

    public static function locataireEstLeBailleur(?Customer $locataire, ?int $bailleurId): bool
    {
        return $locataire?->user_id !== null && (int) $locataire->user_id === $bailleurId;
    }

    /** Le même nom, et le même téléphone ou le même e-mail : un numéro partagé dans une famille ne suffit pas. */
    public static function garantEstLeLocataire(Guarantor $garant, ?Customer $locataire): bool
    {
        if ($locataire === null) {
            return false;
        }
        $nom = fn (Guarantor|Customer $p): string => Str::lower(Str::squish(Str::ascii($p->first_name.' '.$p->last_name)));
        $chiffres = fn (?string $numero): string => substr((string) preg_replace('/\D/', '', (string) $numero), -9);
        $email = Str::lower(trim((string) $garant->email));

        return $nom($garant) !== '' && $nom($garant) === $nom($locataire)
            && (($chiffres($garant->phone) !== '' && $chiffres($garant->phone) === $chiffres($locataire->phone))
                || ($email !== '' && $email === Str::lower(trim((string) $locataire->email))));
    }

    /** Avant de figer un brouillon, par code comme sur papier. Un avenant en attente ne se corrige plus : il n'est pas rejugé. */
    public static function exiger(Lease $bail): void
    {
        if ($bail->status !== LeaseStatus::Draft) {
            return;
        }
        abort_code_if(self::saisonnierSansFin($bail->type, $bail->end_date), 422, 'lease_signature.seasonal_without_end');
        abort_code_if(self::locataireEstLeBailleur($bail->tenant, $bail->landlord_id), 422, 'lease.tenant_is_landlord');
        abort_code_if($bail->guarantors->contains(fn (Guarantor $g): bool => self::garantEstLeLocataire($g, $bail->tenant)), 422, 'lease.guarantor_is_tenant');
    }
}
