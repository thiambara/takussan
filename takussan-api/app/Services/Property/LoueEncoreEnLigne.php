<?php

namespace App\Services\Property;

use App\Models\Property;
use App\Services\Lease\BauxEnCours;

/**
 * TCK-3536 (P300.01) — les biens encore EN LIGNE alors qu'un bail en vigueur les tient, qu'il ait commencé ou non.
 * L'activation d'un bail ne change aucun statut (l'annonce peut servir à relouer, TCK-3353) : l'écran le signale, et
 * propose « Passer le bien en « Loué » ».
 *
 * « En ligne » est {@see Property::scopePublic()}, « en vigueur » {@see BauxEnCours::enVigueur()}. Seul un bien À LOUER
 * compte : un logement en vente dont le locataire reste dans les lieux garde son annonce.
 */
final class LoueEncoreEnLigne
{
    /**
     * Une requête, quel que soit le nombre de biens.
     *
     * @param  list<int>  $ids
     * @param  int|null  $agencyId  ne retenir que les biens de cette agence
     * @return list<int>
     */
    public static function parmi(array $ids, ?int $agencyId = null): array
    {
        return $ids === [] ? [] : Property::query()->public()->forRent()
            ->whereIn('properties.id', $ids)
            ->when($agencyId !== null, fn ($q) => $q->where('properties.agency_id', $agencyId))
            ->whereIn('properties.id', BauxEnCours::enVigueur()->select('property_id'))
            ->pluck('properties.id')->map(fn ($id): int => (int) $id)->all();
    }
}
