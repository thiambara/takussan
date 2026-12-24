<?php

namespace App\Services\Radar\Targets;

use App\Models\Enums\ReferentialStatus;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Services\Geo\GeoNeighborhoodResolver;

/**
 * TCK-3440 (P292.01) — les lieux du référentiel tels qu'une cible du Radar les nomme. Une cible garde le nom du jour de sa
 * saisie ; un quartier ou une ville renommé, un quartier fusionné, restent désignés par leur ancien nom (TCK-1080,
 * TCK-1052, TCK-1169). Un nom repris par un autre lieu désigne les deux.
 *
 * Les noms se comparent en mots repliés par {@see self::words()}, accents distincts (ADR-0062 §1). Le référentiel est lu
 * une fois par instance.
 */
final class RadarPlaceNames
{
    /** Une chaîne de fusions plus longue est une donnée corrompue (`GeoNeighborhood::SAUTS_MAX`). */
    private const MAX_HOPS = 5;

    /** @var array<int, list<string>> toutes les écritures de chaque ville, la première est son nom actuel */
    private array $cities = [];

    /** @var array<int, array{city: int, name: string, approved: bool, spellings: list<string>}> les quartiers non fusionnés, avec les écritures de ceux qu'ils ont absorbés */
    private array $neighborhoods = [];

    /** @var list<string>|null les noms actuels, relus à chaque carte d'une collecte */
    private ?array $currentNeighborhoods = null;

    /** @var list<string>|null */
    private ?array $currentCities = null;

    public function __construct()
    {
        foreach (GeoCity::query()->orderBy('id')->get(['id', 'name', 'former_names']) as $city) {
            $this->cities[(int) $city->id] = self::spellings($city->name, $city->former_names);
        }

        $rows = GeoNeighborhood::query()->orderBy('id')
            ->get(['id', 'geo_city_id', 'name', 'status', 'merged_into_id', 'former_names'])->keyBy('id');
        foreach ($rows as $row) {
            $target = $row;
            for ($hop = 0; $hop < self::MAX_HOPS && $target?->merged_into_id !== null; $hop++) {
                $target = $rows->get($target->merged_into_id);
            }
            if ($target === null || $target->merged_into_id !== null || $target->status === ReferentialStatus::Rejected) {
                continue;
            }
            $id = (int) $target->id;
            $this->neighborhoods[$id] ??= [
                'city' => (int) $target->geo_city_id,
                'name' => self::words($target->name),
                'approved' => $target->status === ReferentialStatus::Approved,
                'spellings' => [],
            ];
            array_push($this->neighborhoods[$id]['spellings'], ...self::spellings($row->name, $row->former_names));
        }
    }

    /** Un nom en mots repliés (clé du référentiel, toute ponctuation en espace) : « Almadies, Dakar » → « almadies dakar ». */
    public static function words(?string $text): string
    {
        return trim((string) preg_replace('/[^\p{L}\p{N}]+/u', ' ', GeoNeighborhoodResolver::cle((string) $text)));
    }

    /**
     * @param  string  $name  en mots repliés
     * @return list<int> les villes qui portent ou ont porté ce nom
     */
    public function cityIds(string $name): array
    {
        return $name === '' ? [] : array_keys(array_filter($this->cities, static fn (array $spellings): bool => in_array($name, $spellings, true)));
    }

    /**
     * @param  string  $name  en mots repliés
     * @param  string  $city  en mots repliés ; vide : toutes les villes
     * @return list<int> les quartiers qui portent ou ont porté ce nom, la cible à la place d'un quartier fusionné
     */
    public function neighborhoodIds(string $name, string $city = ''): array
    {
        if ($name === '') {
            return [];
        }
        $cities = $city === '' ? null : $this->cityIds($city);

        return array_keys(array_filter($this->neighborhoods, static fn (array $n): bool => in_array($name, $n['spellings'], true)
            && ($cities === null || in_array($n['city'], $cities, true))));
    }

    /** @return list<string> le nom, et toute autre écriture des villes qu'il désigne */
    public function citySpellings(string $name): array
    {
        return self::distinct([$name, ...array_merge(...array_map(fn (int $id): array => $this->cities[$id], $this->cityIds($name)))]);
    }

    /** @return list<string> le nom, et toute autre écriture des quartiers qu'il désigne */
    public function neighborhoodSpellings(string $name, string $city = ''): array
    {
        return self::distinct([$name, ...array_merge(...array_map(fn (int $id): array => $this->neighborhoods[$id]['spellings'], $this->neighborhoodIds($name, $city)))]);
    }

    /** @return list<string> les noms actuels des quartiers approuvés */
    public function currentNeighborhoods(): array
    {
        return $this->currentNeighborhoods ??= self::distinct(array_column(array_filter($this->neighborhoods, static fn (array $n): bool => $n['approved']), 'name'));
    }

    /** @return list<string> les noms actuels des villes */
    public function currentCities(): array
    {
        return $this->currentCities ??= self::distinct(array_map(static fn (array $spellings): string => $spellings[0] ?? '', $this->cities));
    }

    /** @return list<string> */
    private static function spellings(mixed $name, mixed $formerNames): array
    {
        return self::distinct(array_map(
            static fn (mixed $spelling): string => self::words(is_string($spelling) ? $spelling : null),
            [$name, ...(is_array($formerNames) ? $formerNames : [])],
        ));
    }

    /**
     * @param  array<array-key, string>  $names
     * @return list<string>
     */
    private static function distinct(array $names): array
    {
        return array_values(array_unique(array_filter($names, static fn (string $name): bool => $name !== '')));
    }
}
