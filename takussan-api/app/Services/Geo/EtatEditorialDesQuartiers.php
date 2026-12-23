<?php

namespace App\Services\Geo;

use App\Models\Enums\ReferentialStatus;
use App\Models\GeoNeighborhood;
use App\Models\PlaceText;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3056 — ce qui manque à la page publique d'un quartier : sa photo (ADR-0109) et ses textes de lieu
 * (ADR-0141 § 5). UNE définition de « sans photo » et de « sans texte », lue par le filtre de la console
 * (`filter[photo]=none`, `filter[text]=none`) et par son résumé (`meta.summary`) : le compte affiché est
 * celui de la liste qu'on obtient en cliquant.
 *
 * « Sans texte » = aucun texte **français** (`PlaceText::LOCALE_REPLI`, la langue servie à défaut d'une
 * autre), ni brouillon ni publié : l'état `none` de `text.fr`. Un brouillon n'est donc pas « sans texte » —
 * il attend une relecture, pas une rédaction.
 */
final class EtatEditorialDesQuartiers
{
    /** La provenance écrite par `GeoNeighborhoodCoverController` => l'état rendu à la console. */
    private const PROVENANCES = ['upload' => 'uploaded', 'wikimedia' => 'commons'];

    /** @return 'none'|'uploaded'|'commons' */
    public static function photo(GeoNeighborhood $quartier): string
    {
        $media = $quartier->getFirstMedia('cover');
        if ($media === null) {
            return 'none';
        }

        return self::PROVENANCES[(string) $media->getCustomProperty('source', 'upload')] ?? 'uploaded';
    }

    /**
     * Les états des textes, par quartier et par langue écrite, en une requête.
     *
     * @param  list<int>  $ids
     * @return array<int, array<string, 'none'|'draft'|'published'>>
     */
    public static function textes(array $ids): array
    {
        $vide = array_fill_keys(PlaceText::LOCALES, 'none');
        $etats = array_fill_keys($ids, $vide);
        if ($ids === []) {
            return $etats;
        }

        PlaceText::query()
            ->where('place_type', PlaceText::TYPE_NEIGHBORHOOD)
            ->whereIn('place_id', $ids)
            ->get(['place_id', 'locale', 'published_at'])
            ->each(function (PlaceText $t) use (&$etats) {
                if (in_array($t->locale, PlaceText::LOCALES, true)) {
                    $etats[(int) $t->place_id][$t->locale] = $t->published_at !== null ? 'published' : 'draft';
                }
            });

        return $etats;
    }

    /** @param  Builder<GeoNeighborhood>  $query */
    public static function sansTexte(Builder $query): void
    {
        $query->whereNotExists(fn (QueryBuilder $q) => $q->select(DB::raw(1))
            ->from('place_texts')
            ->where('place_texts.place_type', PlaceText::TYPE_NEIGHBORHOOD)
            ->whereColumn('place_texts.place_id', 'geo_neighborhoods.id')
            ->where('place_texts.locale', PlaceText::LOCALE_REPLI));
    }

    /** @param  Builder<GeoNeighborhood>  $query */
    public static function sansPhoto(Builder $query): void
    {
        $query->whereNotExists(fn (QueryBuilder $q) => $q->select(DB::raw(1))
            ->from('media')
            ->where('media.model_type', (new GeoNeighborhood)->getMorphClass())
            ->whereColumn('media.model_id', 'geo_neighborhoods.id')
            ->where('media.collection_name', 'cover'));
    }

    /**
     * « 48 quartiers à Dakar · 19 sans texte » : les quartiers APPROUVÉS non fusionnés de la ville (de
     * toutes les villes sans elle), indépendamment de la page, de la recherche et des autres filtres.
     *
     * @return array{neighborhoods: int, without_text: int, without_photo: int}
     */
    public static function resume(?int $villeId): array
    {
        $base = fn () => GeoNeighborhood::query()
            ->where('status', ReferentialStatus::Approved->value)
            ->whereNull('merged_into_id')
            ->when($villeId !== null, fn (Builder $q) => $q->where('geo_city_id', $villeId));

        return [
            'neighborhoods' => $base()->count(),
            'without_text' => $base()->tap(fn (Builder $q) => self::sansTexte($q))->count(),
            'without_photo' => $base()->tap(fn (Builder $q) => self::sansPhoto($q))->count(),
        ];
    }
}
