<?php

namespace App\Models\Enums;

use App\Services\Announcements\AnnouncementAudienceScope;

/**
 * TCK-3054 (ADR-0005, amendement du 2026-12-03, point 1) — les critères de public d'une annonce,
 * `segment.audiences` : des publics qu'aucun profil ne porte. La définition de chacun vit dans
 * {@see AnnouncementAudienceScope}, une fois.
 */
enum AnnouncementAudience: string
{
    /** Compte titulaire d'une location en cours (`Lease::scopeLocationsEnCours()`). */
    case Tenants = 'tenants';

    /** Compte qui a une réservation ou une visite, sans borne de date. */
    case Clients = 'clients';

    /** @return list<string> */
    public static function values(): array
    {
        return array_map(fn (self $cas) => $cas->value, self::cases());
    }
}
