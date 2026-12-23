<?php

namespace App\Services\Radar\Observatory;

use App\Models\Property;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3064 (décision 6a) — « la source disparue d'un bien », écrite une fois : une annonce dont la disparition est constatée
 * (`source_gone_at`) et qui représente un bien non supprimé — publié par le Radar (`property_id`), ou doublon d'une annonce
 * publiée (`pl.property_id`) ou d'un bien du catalogue (`duplicate_of_property_id`).
 *
 * Deux lecteurs : la section `gone_sources` de l'observatoire ({@see RadarObservatory}), qui liste aussi les biens qui ne sont
 * plus publics (drapeau `public`), et la file des sources disparues de la console (`filter[source_gone]=1`,
 * `source_gone_online` du tableau de bord), qui ne garde que les biens ENCORE publics ({@see self::online()}).
 *
 * Alias : `l` l'annonce, `pl` l'annonce dont elle est le doublon, `p` le bien.
 */
final class RadarGoneSources
{
    /** Le bien représenté, par ordre de préférence. */
    public const PROPERTY_ID = 'coalesce(l.property_id, pl.property_id, l.duplicate_of_property_id)';

    public static function query(): Builder
    {
        return DB::table('radar_listings as l')
            ->leftJoin('radar_listings as pl', 'pl.id', '=', 'l.duplicate_of_listing_id')
            ->join('properties as p', 'p.id', '=', DB::raw(self::PROPERTY_ID))
            ->whereNotNull('l.source_gone_at')
            ->whereNull('p.deleted_at');
    }

    /** Celles dont le bien est encore public ({@see Property::scopePublic()}) : la file à relire. */
    public static function online(): Builder
    {
        return self::query()->whereIn('p.id', Property::query()->public()->select('properties.id'));
    }

    /**
     * Le bien représenté de chacune de ces annonces, quand elle est dans la file.
     *
     * @param  list<int>  $listingIds
     * @return array<int, int> identifiant d'annonce → identifiant de bien
     */
    public static function propertyIdsOf(array $listingIds): array
    {
        if ($listingIds === []) {
            return [];
        }

        return self::query()
            ->whereIn('l.id', $listingIds)
            ->select(['l.id as listing_id', 'p.id as property_id'])
            ->get()
            ->mapWithKeys(fn ($row) => [(int) $row->listing_id => (int) $row->property_id])
            ->all();
    }
}
