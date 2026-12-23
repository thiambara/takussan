<?php

namespace App\Services\Radar;

use App\Models\Property;
use App\Models\RadarListing;

/**
 * P265 (ADR-0079, amendement du 2026-12-23) — ce qu'un bien publié sous mandat Takussan ne permet pas à l'espace des mandats.
 *
 * La marque est `metadata.radar_mandate`, écrite à la publication ({@see RadarPublisher}) et passée à faux par la reprise
 * ({@see RadarMandateTakeBack}) : un bien repris, ou publié dans le compte de l'annonceur, n'est pas concerné. Aucune requête
 * n'écrit `metadata`.
 */
final class MandatedProperty
{
    /** Le STOP de l'annonceur est définitif : son bien sous mandat ne se remet pas en ligne (TCK-3233). */
    public const OPTED_OUT = 'property.advertiser_opted_out';

    /** Sa copie échapperait au STOP et à la reprise, qui trouvent les biens par leur annonce (TCK-3235). */
    public const NOT_DUPLICABLE = 'property.mandate_not_duplicable';

    public static function is(Property $property): bool
    {
        return ((array) $property->metadata)['radar_mandate'] ?? false;
    }

    /**
     * Ceux de ces biens qui sont sous mandat et dont l'annonceur a dit STOP. Une requête au plus, aucune sans bien sous mandat.
     *
     * @param  iterable<Property>  $properties
     * @return list<int>
     */
    public static function optedOut(iterable $properties): array
    {
        $ids = collect($properties)->filter(fn (Property $property): bool => self::is($property))->map(fn (Property $property): int => (int) $property->getKey())->values()->all();

        return $ids === [] ? [] : RadarListing::query()
            ->whereIn('property_id', $ids)
            ->whereHas('advertiser', fn ($query) => $query->whereNotNull('do_not_contact_at'))
            ->distinct()->pluck('property_id')->map(fn ($id): int => (int) $id)->all();
    }
}
