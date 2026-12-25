<?php

namespace App\Services\Lease;

use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Lease;
use App\Models\User;
use Carbon\CarbonImmutable;

/**
 * ADR-0152 (P324.01, TCK-3756) — un bail activé après son début déclare ce qui était réglé avant Takussan : jusqu'à quel mois les
 * loyers, et si la caution est versée. L'agence répond à l'envoi en signature ou à l'activation sur papier ; la réponse vaut
 * jusqu'à l'activation, et `LeaseService` écrit l'échéancier d'après elle. Un mois déclaré réglé n'a pas d'échéance.
 */
final class RepriseDuBail
{
    /** La réponse « aucun mois réglé » : une absence de réponse n'en est pas une. */
    public const AUCUN = 'none';

    /** Un loyer payé d'avance se déclare jusqu'à onze mois après le mois courant (un bail annuel règle douze mois d'un coup). */
    private const MOIS_D_AVANCE = 11;

    /** ADR-0152 § 7 — sans mois déclaré réglé, un bail commencé plus de trente jours avant sa signature était déjà occupé. */
    private const JOURS_D_OCCUPATION = 30;

    /** Un bail commencé avant aujourd'hui, pas encore activé. Une vente n'a pas de loyer. */
    public static function demandee(Lease $bail): bool
    {
        return $bail->type !== LeaseType::Sale
            && in_array($bail->status, [LeaseStatus::Draft, LeaseStatus::PendingSignature], true)
            && $bail->start_date !== null
            && CarbonImmutable::parse($bail->start_date)->startOfDay()->lt(CarbonImmutable::today());
    }

    /** La caution d'un renouvellement est celle du bail d'origine : elle ne se déclare pas. */
    public static function cautionDemandee(Lease $bail): bool
    {
        return self::demandee($bail) && (float) ($bail->deposit_amount ?? 0) > 0 && $bail->renewed_from_lease_id === null;
    }

    /** La réponse déjà donnée vaut encore : un bail dont les dates ont changé depuis peut l'avoir périmée. */
    public static function dejaDeclaree(Lease $bail): bool
    {
        return $bail->settlement_declared_at !== null
            && ($bail->rent_settled_until === null || self::moisPossible($bail, $bail->rent_settled_until->format('Y-m')));
    }

    /** @return array{from: string, to: string} les mois `Y-m` que l'agence peut déclarer réglés */
    public static function moisPossibles(Lease $bail): array
    {
        $dernier = CarbonImmutable::today()->startOfMonth()->addMonths(self::MOIS_D_AVANCE);
        if ($bail->end_date !== null) {
            $dernier = $dernier->min(CarbonImmutable::parse($bail->end_date)->startOfMonth());
        }

        return ['from' => CarbonImmutable::parse($bail->start_date)->format('Y-m'), 'to' => $dernier->format('Y-m')];
    }

    public static function moisPossible(Lease $bail, string $mois): bool
    {
        ['from' => $premier, 'to' => $dernier] = self::moisPossibles($bail);

        return preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $mois) === 1 && $mois >= $premier && $mois <= $dernier;
    }

    /**
     * Pose la déclaration sur la ligne verrouillée, sans l'enregistrer. Rien n'est demandé : aucune n'est gardée. Demandée et
     * absente : celle d'avant reste (un renvoi en signature ne repose pas la question).
     *
     * @param  array{rent_settled_until?: ?string, deposit_settled?: mixed, arrears_rent?: mixed}  $declaration
     */
    public static function poser(Lease $bail, array $declaration, User $par): void
    {
        $mois = $declaration['rent_settled_until'] ?? null;
        if (self::demandee($bail) && $mois === null && self::dejaDeclaree($bail)) {
            return;
        }
        $repondu = self::demandee($bail) && $mois !== null;
        $bail->forceFill([
            'rent_settled_until' => $repondu && $mois !== self::AUCUN ? $mois.'-01' : null,
            'deposit_settled' => $repondu && self::cautionDemandee($bail) && filter_var($declaration['deposit_settled'] ?? false, FILTER_VALIDATE_BOOL),
            'arrears_rent' => $repondu ? ($declaration['arrears_rent'] ?? null) : null,
            'settlement_declared_by_id' => $repondu ? $par->id : null,
            'settlement_declared_at' => $repondu ? now() : null,
        ]);
    }

    /**
     * ADR-0152 § 7 (P324.09, TCK-3766) — le locataire occupait déjà les lieux à la signature : un mois d'avant elle est déclaré
     * réglé, ou le bail a commencé plus de trente jours avant. Ni bienvenue, ni liste d'entrée.
     */
    public static function dejaDansLesLieux(Lease $bail): bool
    {
        if ($bail->signed_at === null) {
            return false;
        }
        $signature = CarbonImmutable::parse($bail->signed_at)->startOfDay();

        return ($bail->rent_settled_until !== null && CarbonImmutable::parse($bail->rent_settled_until)->lt($signature->startOfMonth()))
            || ($bail->start_date !== null && CarbonImmutable::parse($bail->start_date)->startOfDay()->lt($signature->subDays(self::JOURS_D_OCCUPATION)));
    }

    /** Le premier jour du dernier mois déclaré réglé. */
    public static function dernierMoisRegle(Lease $bail): ?CarbonImmutable
    {
        return $bail->rent_settled_until === null ? null : CarbonImmutable::parse($bail->rent_settled_until)->startOfMonth();
    }

    /** Tous les loyers du bail sont déclarés réglés : il n'a pas d'échéancier de loyers, et n'en attend pas. */
    public static function toutRegle(Lease $bail): bool
    {
        $dernier = self::dernierMoisRegle($bail);

        return $dernier !== null && $bail->end_date !== null
            && $dernier->gte(CarbonImmutable::parse($bail->end_date)->startOfMonth());
    }

    /** P324.06 — le loyer d'alors, pour un mois antérieur à celui de la déclaration ; `null` : le loyer du bail. */
    public static function loyerDAlors(Lease $bail, \DateTimeInterface $mois): ?float
    {
        if ($bail->arrears_rent === null || $bail->settlement_declared_at === null) {
            return null;
        }

        return CarbonImmutable::instance($mois)->startOfMonth()->lt(CarbonImmutable::instance($bail->settlement_declared_at)->startOfMonth())
            ? (float) $bail->arrears_rent
            : null;
    }
}
