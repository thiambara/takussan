<?php

namespace App\Services\Lecture;

use App\Models\User;

/**
 * TCK-3708 (P314.09) — le nom de qui a pris une décision, comme pour un reversement (P293.06) : au seul personnel de
 * l'agence, et jamais à la personne que la décision concerne, même du personnel.
 *
 * L'agence du lecteur (`User::staffAgencyId()`) se passe en argument : la lire coûte des requêtes, et une liste la
 * demanderait à chaque ligne.
 */
final class Decideur
{
    public static function lisiblePar(?User $lecteur, ?int $agenceDuLecteur, mixed $agencyId, mixed $concerneId): bool
    {
        return $lecteur !== null
            && $agenceDuLecteur !== null
            && $agenceDuLecteur === (int) $agencyId
            && (int) $lecteur->id !== (int) $concerneId;
    }

    /** @return array{id: int, name: string}|null */
    public static function nom(?User $decideur): ?array
    {
        return $decideur === null ? null : ['id' => $decideur->id, 'name' => $decideur->nameWithoutContact()];
    }
}
