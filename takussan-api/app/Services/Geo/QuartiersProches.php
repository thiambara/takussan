<?php

namespace App\Services\Geo;

use App\Models\Enums\ReferentialStatus;
use App\Models\GeoNeighborhood;
use Illuminate\Support\Collection;

/**
 * TCK-788 (P17.02) — pour chaque proposition, les quartiers APPROUVÉS de sa ville dont la clé repliée
 * sans accents ni ponctuation coïncide : le double probable, à fusionner. Le résolveur, lui, garde les
 * accents (ADR-0062 § 1) ; c'est ici seulement qu'on les ignore. Une requête pour la page, et non une
 * par ligne.
 *
 * TCK-3056 — extrait de `GeoNeighborhoodAdminController` : la file unique des Référentiels
 * (`ReferentialProposals`) le lit aussi.
 *
 * TCK-3654 (P312.01) — les anciens noms des quartiers approuvés comptent aussi : la proposition au premier nom d'un
 * quartier renommé est son double.
 */
final class QuartiersProches
{
    /**
     * @param  Collection<int, GeoNeighborhood>  $lignes
     * @return array<int, list<array{id: int, name: string}>>
     */
    public static function pour(Collection $lignes): array
    {
        $propositions = $lignes->filter(fn (GeoNeighborhood $q) => $q->status === ReferentialStatus::Pending);
        if ($propositions->isEmpty()) {
            return [];
        }

        $parVille = GeoNeighborhood::query()
            ->whereIn('geo_city_id', $propositions->pluck('geo_city_id')->unique()->values())
            ->where('status', ReferentialStatus::Approved)
            ->whereNull('merged_into_id')
            // TCK-1119 (P87.03) — l'ordre ICU du référentiel public.
            ->orderByRaw('name COLLATE "und-x-icu"')
            ->get(['id', 'geo_city_id', 'name', 'former_names'])
            ->groupBy(fn (GeoNeighborhood $q) => array_values(array_unique(array_map(
                static fn (string $nom) => $q->geo_city_id.'|'.GeoNeighborhoodResolver::cleSansAccents($nom),
                array_filter([$q->name, ...($q->former_names ?? [])], is_string(...)),
            ))));

        $proches = [];
        foreach ($propositions as $q) {
            $proches[$q->id] = ($parVille[$q->geo_city_id.'|'.GeoNeighborhoodResolver::cleSansAccents($q->name)] ?? collect())
                ->map(fn (GeoNeighborhood $a) => ['id' => (int) $a->id, 'name' => $a->name])
                ->values()
                ->all();
        }

        return $proches;
    }
}
