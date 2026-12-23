<?php

namespace App\Services\Market;

use App\Models\Enums\ContractType;
use App\Models\Enums\Currency;
use App\Models\Enums\RentPeriod;
use App\Models\MarketIndexSnapshot;
use App\Models\PlaceText;
use App\Models\Property;
use App\Services\Places\CompteursDuLieu;
use App\Services\Seo\IndexNow;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3031 (ADR-0141 § 3) — l'indice Takussan des prix DEMANDÉS, méthode n° {@see self::METHOD_VERSION}.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * QUELLES ANNONCES : « EN LIGNE À UN MOMENT DES 90 JOURS QUI PRÉCÈDENT LA FIN DU MOIS »
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Aucune table ne date les passages en ligne : on les reconstitue de `published_at` (posé à chaque
 * publication, effacé par la dépublication, l'archivage et le verrou de modération) et de
 * `left_public_at` (TCK-3022 : posé à la sortie de `scopePublic`, effacé au retour). Fenêtre
 * `[début, fin[`, `fin` = minuit (heure de Dakar) du premier jour du mois suivant, `début` = `fin` − 90 j.
 * Un bien entre dans l'indice si, à la fois :
 *
 * · il n'est pas un bien de test, est en XOF, et n'est pas supprimé ;
 * · `published_at` est posé ET antérieur à `fin` ;
 * · il est EN LIGNE MAINTENANT (`scopePublic`, ADR-0097, composé, jamais recopié), OU il est sorti
 *   du public à partir de `début` (`left_public_at >= début`).
 *
 * Ce que la règle manque, toujours dans le sens du SOUS-COMPTE, jamais d'un faux :
 * · un bien dépublié, rendu privé, archivé, masqué par la modération ou retiré par la révocation
 *   d'un annonceur du Radar (tous effacent `published_at`) — seuls loué, vendu, indisponible, en
 *   maintenance restent comptés après leur sortie ;
 * · un bien republié après `fin` (`publish()` réécrit `published_at` à chaque fois) ;
 * · un bien d'une agence suspendue depuis (la suspension ne date rien : ni en ligne, ni sorti) ;
 * · un bien supprimé depuis.
 * Et ce qu'elle compte à tort : un bien en ligne aujourd'hui, publié avant `fin`, mais sorti avant
 * `début` puis revenu après `fin` (`left_public_at` est effacé au retour) — un seul passage est daté.
 * La reprise de TCK-3022 a posé `left_public_at = updated_at` sur les biens loués, vendus… existants :
 * une borne haute, donc un bien sorti avant la fenêtre peut y compter s'il a été écrit depuis.
 *
 * Le contrat, le type, la période de loyer, les chambres, la surface et le lieu sont ceux
 * d'AUJOURD'HUI : seul le prix a un historique.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * QUEL PRIX : LE DERNIER DE LA FENÊTRE
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * L'instant de référence est `min(fin, left_public_at)` : la fin de la fenêtre, ou la sortie du
 * public si elle la précède. Le prix à cet instant est l'`old_price` du PREMIER changement
 * (`PropertyPriceHistory`, écrit par `PropertyObserver::updated`) daté de cet instant ou après ; sans
 * changement postérieur, le prix actuel. Un changement de prix écrit dans la même seconde que la
 * sortie n'a jamais été affiché : il ne compte pas (`changed_at >= instant`).
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * LES CASES ET LA STATISTIQUE
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Contrats et types regroupés : ceux de {@see CompteursDuLieu} (TCK-3026), relus, jamais recopiés —
 * `short-stay` n'y entre pas. Location `rent` en loyer MENSUEL (annuel ÷ 12) ; vente en prix au m²
 * (surface > 0). Par ville et par quartier du référentiel. Chambres : 1, 2, 3, 4 (= 4 et plus) pour
 * la location d'`apartment` et de `house`, plus la case `null` (toutes chambres) ; seulement `null`
 * ailleurs.
 *
 * Quantiles CONTINUS (interpolation linéaire, la définition de `percentile_cont` de PostgreSQL et de
 * `PERCENTILE.INC`) : `q(p) = v[⌊h⌋] + (h − ⌊h⌋)(v[⌊h⌋+1] − v[⌊h⌋])`, `h = p(n − 1)`, sur les valeurs
 * triées. Q1 et Q3 de l'échantillon BRUT fixent les bornes `[Q1 − 1,5 IQR ; Q3 + 1,5 IQR]` ; les
 * valeurs dehors sont écartées ; médiane, Q1 et Q3 PUBLIÉS sont recalculés sur les valeurs retenues,
 * et `sample_size` les compte. `is_published = sample_size >= 10`.
 *
 * Le Radar n'y entre pas (ADR-0077) : aucune table `radar_*` n'est lue. Un bien publié POUR un
 * annonceur du Radar (`RadarPublisher`) est une annonce en ligne sur Takussan, et compte.
 */
final class IndiceDesPrix
{
    public const METHOD_VERSION = 1;

    public const SEUIL = 10;

    public const FENETRE_JOURS = 90;

    public const CHAMBRES_MAX = 4;

    public const FUSEAU = 'Africa/Dakar';

    /** Les contrats de l'indice : `short-stay` en est exclu (ADR-0141 § 3). */
    public const CONTRATS = ['rent', 'sale'];

    /** Les types regroupés qui portent une case par nombre de chambres, en location. */
    public const GROUPES_PAR_CHAMBRES = ['apartment', 'house'];

    public function __construct(private readonly IndexNow $indexNow) {}

    /** Le premier jour du mois mesuré, à minuit de Dakar. */
    public static function periode(string $mois): CarbonImmutable
    {
        return CarbonImmutable::createFromFormat('!Y-m', $mois, self::FUSEAU)->startOfMonth();
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} `[début, fin[` en UTC */
    public static function fenetre(CarbonImmutable $periode): array
    {
        $fin = $periode->setTimezone(self::FUSEAU)->startOfMonth()->addMonthNoOverflow()->utc();

        return [$fin->subDays(self::FENETRE_JOURS), $fin];
    }

    /**
     * Fige le mois : écrit toutes ses cases dans une transaction, ou RIEN s'il en a déjà une pour
     * cette version de méthode. Notifie IndexNow après validation, seulement si une case publiée a
     * été écrite.
     *
     * @return array{figee: bool, ecrites: int, publiees: int}
     */
    public function figer(CarbonImmutable $periode): array
    {
        $jour = $periode->setTimezone(self::FUSEAU)->startOfMonth()->toDateString();

        $resultat = DB::transaction(function () use ($periode, $jour) {
            // Deux exécutions concurrentes du même mois se sérialisent ici, jusqu'à la fin de la transaction.
            DB::select('SELECT pg_advisory_xact_lock(?)', [crc32("market-index:{$jour}:".self::METHOD_VERSION)]);

            $dejaFige = MarketIndexSnapshot::query()
                ->whereDate('period', $jour)
                ->where('method_version', self::METHOD_VERSION)
                ->exists();
            if ($dejaFige) {
                return ['figee' => true, 'ecrites' => 0, 'publiees' => 0];
            }

            $maintenant = now();
            $lignes = array_map(fn (array $case) => $case + [
                'period' => $jour,
                'method_version' => self::METHOD_VERSION,
                'computed_at' => $maintenant,
                'created_at' => $maintenant,
                'updated_at' => $maintenant,
            ], $this->cases($periode));

            $ecrites = 0;
            foreach (array_chunk($lignes, 500) as $lot) {
                // Ajout seul : une case déjà là (course perdue malgré le verrou) n'est jamais réécrite.
                $ecrites += MarketIndexSnapshot::query()->insertOrIgnore($lot);
            }

            return [
                'figee' => false,
                'ecrites' => $ecrites,
                'publiees' => count(array_filter($lignes, fn ($l) => $l['is_published'])),
            ];
        });

        if ($resultat['ecrites'] > 0 && $resultat['publiees'] > 0) {
            $this->indexNow->notifierChemins(['/price-index'], ['fr', 'en']);
        }

        return $resultat;
    }

    /**
     * Les cases calculées du mois (sans les écrire), une par lieu × contrat × type × chambres.
     *
     * @return list<array{place_type: string, place_id: int, contract: string, type_group: string, bedrooms: int|null, metric: string, median: float, q1: float, q3: float, sample_size: int, is_published: bool}>
     */
    public function cases(CarbonImmutable $periode): array
    {
        /** @var array<string, array{0: array<string, mixed>, 1: list<float>}> $groupes */
        $groupes = [];
        foreach ($this->annonces($periode) as $a) {
            foreach ($this->clesDe($a) as $cle => $case) {
                $groupes[$cle] ??= [$case, []];
                $groupes[$cle][1][] = $a['valeur'];
            }
        }
        ksort($groupes);

        $cases = [];
        foreach ($groupes as [$case, $valeurs]) {
            $stats = self::statistiques($valeurs);
            $cases[] = $case + $stats + ['is_published' => $stats['sample_size'] >= self::SEUIL];
        }

        return $cases;
    }

    /**
     * Les annonces retenues de la fenêtre, à leur valeur mesurée (loyer mensuel ou prix au m²).
     *
     * @return list<array{id: int, contract: string, type_group: string, bedrooms: int|null, city_id: int|null, neighborhood_id: int|null, metric: string, valeur: float}>
     */
    public function annonces(CarbonImmutable $periode): array
    {
        [$debut, $fin] = self::fenetre($periode);
        $d = $debut->format('Y-m-d H:i:s');
        $f = $fin->format('Y-m-d H:i:s');

        $contrats = CompteursDuLieu::contrats();
        $groupeDe = [];
        foreach (CompteursDuLieu::typesRegroupes() as $groupe => $types) {
            foreach ($types as $type) {
                $groupeDe[$type->value] = $groupe;
            }
        }

        $instant = 'LEAST(?::timestamp, COALESCE(properties.left_public_at, ?::timestamp))';
        $prix = "COALESCE((SELECT h.old_price FROM property_price_histories h WHERE h.property_id = properties.id AND h.changed_at >= {$instant} ORDER BY h.changed_at, h.id LIMIT 1), properties.price)";

        $lignes = Property::query()
            ->join('addresses', function ($jointure) {
                $jointure->on('addresses.addressable_id', '=', 'properties.id')
                    ->where('addresses.addressable_type', '=', Property::class);
            })
            ->where('properties.is_test', false)
            ->where('properties.currency', Currency::XOF->value)
            ->whereNotNull('properties.published_at')
            ->where('properties.published_at', '<', $f)
            ->where(fn ($q) => $q
                ->whereIn('properties.id', Property::query()->public()->select('properties.id'))
                ->orWhere('properties.left_public_at', '>=', $d))
            ->whereRaw('(('.$contrats['rent'].') OR ('.$contrats['sale'].'))')
            ->whereIn('properties.type', array_keys($groupeDe))
            ->selectRaw(
                'properties.id, properties.contract_type, properties.rent_period, properties.type, properties.bedrooms, '
                .'properties.area, addresses.geo_city_id, addresses.geo_neighborhood_id, '.$prix.' AS prix',
                [$f, $f],
            )
            ->orderBy('properties.id')
            ->toBase()
            ->get();

        $annonces = [];
        $vus = [];
        foreach ($lignes as $l) {
            if (isset($vus[$l->id])) {
                continue;
            }
            $vus[$l->id] = true;

            $prixVal = (float) $l->prix;
            if ($prixVal <= 0) {
                continue;
            }
            $estLocation = $l->contract_type === ContractType::Rent->value;
            if ($estLocation) {
                $valeur = $l->rent_period === RentPeriod::Yearly->value ? $prixVal / 12 : $prixVal;
                $metric = MarketIndexSnapshot::METRIC_MONTHLY_RENT;
            } else {
                $surface = (float) $l->area;
                if ($surface <= 0) {
                    continue;
                }
                $valeur = $prixVal / $surface;
                $metric = MarketIndexSnapshot::METRIC_PRICE_PER_SQM;
            }

            $annonces[] = [
                'id' => (int) $l->id,
                'contract' => $estLocation ? 'rent' : 'sale',
                'type_group' => $groupeDe[$l->type],
                'bedrooms' => $l->bedrooms !== null ? (int) $l->bedrooms : null,
                'city_id' => $l->geo_city_id !== null ? (int) $l->geo_city_id : null,
                'neighborhood_id' => $l->geo_neighborhood_id !== null ? (int) $l->geo_neighborhood_id : null,
                'metric' => $metric,
                'valeur' => $valeur,
            ];
        }

        return $annonces;
    }

    /**
     * Les cases où compte une annonce : son lieu (ville, quartier) × (toutes chambres, et sa tranche).
     *
     * @param  array<string, mixed>  $a
     * @return array<string, array<string, mixed>>
     */
    private function clesDe(array $a): array
    {
        $chambres = [null];
        if ($a['contract'] === 'rent' && in_array($a['type_group'], self::GROUPES_PAR_CHAMBRES, true)
            && $a['bedrooms'] !== null && $a['bedrooms'] >= 1) {
            $chambres[] = min($a['bedrooms'], self::CHAMBRES_MAX);
        }

        $lieux = array_filter([
            PlaceText::TYPE_CITY => $a['city_id'],
            PlaceText::TYPE_NEIGHBORHOOD => $a['neighborhood_id'],
        ], fn ($id) => $id !== null);

        $cles = [];
        foreach ($lieux as $type => $id) {
            foreach ($chambres as $c) {
                $case = [
                    'place_type' => $type,
                    'place_id' => $id,
                    'contract' => $a['contract'],
                    'type_group' => $a['type_group'],
                    'bedrooms' => $c,
                    'metric' => $a['metric'],
                ];
                $cles[implode('|', array_map(fn ($v) => $v ?? '-', $case))] = $case;
            }
        }

        return $cles;
    }

    /**
     * Exclusion IQR puis médiane, Q1, Q3 des valeurs retenues (quantiles continus).
     *
     * @param  list<float|int>  $valeurs  non vide
     * @return array{median: float, q1: float, q3: float, sample_size: int}
     */
    public static function statistiques(array $valeurs): array
    {
        sort($valeurs);
        $q1 = self::quantile($valeurs, 0.25);
        $q3 = self::quantile($valeurs, 0.75);
        $ecart = 1.5 * ($q3 - $q1);
        $retenues = array_values(array_filter($valeurs, fn ($v) => $v >= $q1 - $ecart && $v <= $q3 + $ecart));

        return [
            'median' => round(self::quantile($retenues, 0.5), 2),
            'q1' => round(self::quantile($retenues, 0.25), 2),
            'q3' => round(self::quantile($retenues, 0.75), 2),
            'sample_size' => count($retenues),
        ];
    }

    /** @param  list<float|int>  $tries  triées, non vides */
    private static function quantile(array $tries, float $p): float
    {
        $h = $p * (count($tries) - 1);
        $bas = (int) floor($h);
        $haut = min($bas + 1, count($tries) - 1);

        return (float) $tries[$bas] + ($h - $bas) * ((float) $tries[$haut] - (float) $tries[$bas]);
    }
}
