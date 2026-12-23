<?php

namespace App\Services\Places;

use App\Models\Enums\ContractType;
use App\Models\Enums\PropertyType;
use App\Models\Enums\RentPeriod;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\Property;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3026 (ADR-0141 § 2) — les annonces EN LIGNE d'un lieu, par contrat et par type regroupé.
 *
 * - « En ligne » est `Property::scopePublic()` (ADR-0097), composé, jamais recopié.
 * - Le lieu est celui du RÉFÉRENTIEL : `addresses.geo_city_id` / `addresses.geo_neighborhood_id`
 *   (canonisés par `GeoAddressCanonicalizer` à chaque écriture d'adresse), jamais le texte libre.
 * - `total` et le total d'un contrat comptent TOUS les types, ceux hors liste blanche compris
 *   (`warehouse`, `other`…) : la page du lieu et la page lieu × contrat les listent. Seules les
 *   facettes de type sont bornées aux cinq types regroupés.
 * - Une requête agrégée par dimension (`count(DISTINCT …) FILTER`), jamais une par lieu.
 *
 * Mis en cache cinq minutes (comme les listes du référentiel, `max_age=300`) : un compteur de stock
 * peut retarder de cinq minutes ; le TEXTE d'un lieu, lui, n'est jamais mis en cache.
 */
final class CompteursDuLieu
{
    public const TTL = 300;

    /**
     * TCK-3028 (suite) — LA définition des contrats d'un lieu : segment => [contrat, périodes admises], `null` dans les
     * périodes valant « période absente », `null` à la place de la liste valant « toute période ». Le compteur SQL
     * ({@see self::contrats()}) et le filtre du moteur de la liste ({@see self::filtreMoteurDuContrat()}) en sont deux
     * rendus : la liste d'une page `/places/…/{contrat}` contient exactement les biens que son compteur compte.
     *
     * @return array<string, array{0: ContractType, 1: list<RentPeriod|null>|null}>
     */
    private static function definitions(): array
    {
        return [
            'rent' => [ContractType::Rent, [null, RentPeriod::Monthly, RentPeriod::Yearly]],
            'short-stay' => [ContractType::Rent, [RentPeriod::Daily, RentPeriod::Weekly]],
            'sale' => [ContractType::Sale, null],
        ];
    }

    /** Les contrats indexables (segment => condition SQL). Les valeurs viennent des enums. */
    public static function contrats(): array
    {
        $conditions = [];
        foreach (self::definitions() as $segment => [$contrat, $periodes]) {
            $condition = "properties.contract_type = '{$contrat->value}'";
            if ($periodes !== null) {
                $valeurs = array_values(array_filter($periodes));
                $clause = 'properties.rent_period IN ('.self::liste($valeurs).')';
                $condition .= in_array(null, $periodes, true)
                    ? " AND (properties.rent_period IS NULL OR {$clause})"
                    : " AND {$clause}";
            }
            $conditions[$segment] = $condition;
        }

        return $conditions;
    }

    /**
     * TCK-3028 (suite) — la condition du moteur de recherche (Meilisearch) d'un segment de contrat, rendue de la même
     * définition que {@see self::contrats()} ; `null` pour un segment inconnu (la requête le refuse avant).
     */
    public static function filtreMoteurDuContrat(string $segment): ?string
    {
        $definition = self::definitions()[$segment] ?? null;
        if ($definition === null) {
            return null;
        }
        [$contrat, $periodes] = $definition;
        $condition = "contract_type = '{$contrat->value}'";
        if ($periodes !== null) {
            $valeurs = array_values(array_filter($periodes));
            $clause = 'rent_period IN ['.self::liste($valeurs).']';
            $condition .= in_array(null, $periodes, true)
                ? " AND (rent_period IS NULL OR {$clause})"
                : " AND {$clause}";
        }

        return '('.$condition.')';
    }

    /** Les types regroupés (segment => `PropertyType` réunis). */
    public static function typesRegroupes(): array
    {
        return [
            'apartment' => [PropertyType::Apartment, PropertyType::Studio],
            'room' => [PropertyType::Room],
            'house' => [PropertyType::House, PropertyType::Villa],
            'land' => [PropertyType::Land],
            'commercial' => [PropertyType::Office, PropertyType::Shop],
        ];
    }

    /** Les compteurs d'un lieu ; un lieu sans annonce rend des zéros. */
    public function du(GeoCity|GeoNeighborhood $lieu): array
    {
        $colonne = $lieu instanceof GeoCity ? 'geo_city_id' : 'geo_neighborhood_id';
        $id = (int) $lieu->getKey();

        return Cache::remember("places:counts:{$colonne}:{$id}", self::TTL, function () use ($colonne, $id) {
            return $this->parLieu($colonne, [$id])[$id] ?? self::vide();
        });
    }

    /**
     * Les compteurs de tous les lieux d'une dimension qui ont au moins une annonce en ligne.
     *
     * @param  'geo_city_id'|'geo_neighborhood_id'  $colonne
     * @param  list<int>|null  $ids  `null` : tous
     * @return array<int, array<string, mixed>>
     */
    public function parLieu(string $colonne, ?array $ids = null): array
    {
        $selects = [
            DB::raw("addresses.{$colonne} as lieu_id"),
            DB::raw('count(DISTINCT properties.id) as total'),
            DB::raw('max(properties.updated_at) as derniere'),
        ];
        foreach (self::contrats() as $contrat => $condition) {
            $cle = self::alias($contrat);
            $selects[] = DB::raw("count(DISTINCT properties.id) FILTER (WHERE {$condition}) as c_{$cle}");
            foreach (self::typesRegroupes() as $groupe => $types) {
                $selects[] = DB::raw("count(DISTINCT properties.id) FILTER (WHERE ({$condition}) AND properties.type IN (".self::liste($types).")) as c_{$cle}__{$groupe}");
            }
        }

        $lignes = Property::query()
            ->public()
            ->join('addresses', function ($jointure) {
                $jointure->on('addresses.addressable_id', '=', 'properties.id')
                    ->where('addresses.addressable_type', '=', Property::class);
            })
            ->whereNotNull("addresses.{$colonne}")
            ->when($ids !== null, fn ($q) => $q->whereIn("addresses.{$colonne}", $ids))
            ->groupBy("addresses.{$colonne}")
            ->toBase()
            ->get($selects);

        $resultat = [];
        foreach ($lignes as $l) {
            $contrats = [];
            foreach (array_keys(self::contrats()) as $contrat) {
                $cle = self::alias($contrat);
                $types = [];
                foreach (array_keys(self::typesRegroupes()) as $groupe) {
                    $types[$groupe] = (int) $l->{"c_{$cle}__{$groupe}"};
                }
                $contrats[$contrat] = ['total' => (int) $l->{"c_{$cle}"}, 'types' => $types];
            }
            $resultat[(int) $l->lieu_id] = [
                'total' => (int) $l->total,
                'contracts' => $contrats,
                'last_listing_at' => $l->derniere,
            ];
        }

        return $resultat;
    }

    /** Les compteurs d'un lieu sans annonce. */
    public static function vide(): array
    {
        $types = array_fill_keys(array_keys(self::typesRegroupes()), 0);

        return [
            'total' => 0,
            'contracts' => array_map(fn () => ['total' => 0, 'types' => $types], array_flip(array_keys(self::contrats()))),
            'last_listing_at' => null,
        ];
    }

    private static function alias(string $contrat): string
    {
        return str_replace('-', '_', $contrat);
    }

    /** @param  list<\BackedEnum>  $valeurs */
    private static function liste(array $valeurs): string
    {
        return implode(', ', array_map(fn (\BackedEnum $v) => "'".$v->value."'", $valeurs));
    }
}
