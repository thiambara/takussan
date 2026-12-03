<?php

namespace App\Services\Kyc;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Enums\KycDossierStatus;
use DateTimeInterface;
use Illuminate\Support\Carbon;

/**
 * TCK-3080 (audit 09, chantiers A, E, F) — l'état KYC d'une agence tel que la console le lit, en UN seul endroit :
 * la liste des agences, la fiche et la file des passages en agence servent la même énumération.
 *
 * Deux formes, selon le geste de l'appelant (ADR-0047 § 1 : le `super_admin` seul lit le KYC) :
 *
 * - **complète** (`platform.kyc.view`) : `{dossier_id, state: missing|pending|submitted|verified|rejected|expiring,
 *   submitted_at, expires_at}` — `expiring` = dossier vérifié dont l'échéance tombe sous {@see self::EXPIRING_DAYS} jours ;
 * - **réduite** (en dessous) : `{state: verified|expiring|not_verified, expires_at|null}` — ce que dit DÉJÀ
 *   `agencies.is_verified`, plus l'échéance d'une vérification acquise. Elle se dérive de `is_verified` et jamais
 *   du statut du dossier : une agence vérifiée dont le renouvellement est soumis ne le laisse pas voir, et une
 *   agence au dossier soumis se lit `not_verified`.
 */
final class AgencyKycState
{
    /** Le seuil « expire bientôt » de la console (onglet « Expirent sous 30 j », relances J-30). */
    public const EXPIRING_DAYS = 30;

    /** Les états complets, dans l'ordre où la console les nomme. */
    public const STATES = ['missing', 'pending', 'submitted', 'verified', 'rejected', 'expiring'];

    /** Les états de la forme réduite. */
    public const REDUCED_STATES = ['verified', 'expiring', 'not_verified'];

    /**
     * L'état complet d'un dossier (ou de son absence), lu de colonnes brutes : la liste les sélectionne par
     * jointure, la fiche les lit du modèle.
     */
    public static function state(KycDossierStatus|string|null $status, mixed $expiresAt): string
    {
        $status = $status instanceof KycDossierStatus ? $status : KycDossierStatus::tryFrom((string) $status);

        return match ($status) {
            null => 'missing',
            KycDossierStatus::Pending => 'pending',
            KycDossierStatus::Submitted => 'submitted',
            KycDossierStatus::Rejected => 'rejected',
            KycDossierStatus::Verified => self::expiresSoon($expiresAt) ? 'expiring' : 'verified',
        };
    }

    /**
     * @return array{dossier_id: int|null, state: string, submitted_at: string|null, expires_at: string|null}
     */
    public static function full(mixed $dossierId, KycDossierStatus|string|null $status, mixed $submittedAt, mixed $expiresAt): array
    {
        return [
            'dossier_id' => $dossierId === null ? null : (int) $dossierId,
            'state' => self::state($status, $expiresAt),
            'submitted_at' => BaseResource::instantOnWire(self::instant($submittedAt)),
            'expires_at' => BaseResource::instantOnWire(self::instant($expiresAt)),
        ];
    }

    /**
     * @return array{state: string, expires_at: string|null}
     */
    public static function reduced(bool $isVerified, mixed $expiresAt): array
    {
        if (! $isVerified) {
            return ['state' => 'not_verified', 'expires_at' => null];
        }

        return [
            'state' => self::expiresSoon($expiresAt) ? 'expiring' : 'verified',
            'expires_at' => BaseResource::instantOnWire(self::instant($expiresAt)),
        ];
    }

    private static function expiresSoon(mixed $expiresAt): bool
    {
        $instant = self::instant($expiresAt);

        return $instant !== null && $instant->lte(now()->addDays(self::EXPIRING_DAYS));
    }

    private static function instant(mixed $value): ?Carbon
    {
        if ($value === null || $value === '') {
            return null;
        }

        return $value instanceof DateTimeInterface ? Carbon::instance($value) : Carbon::parse((string) $value);
    }
}
