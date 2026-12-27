<?php

namespace App\Services\Market;

use App\Models\DuplicateSuspicion;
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
 * · un bien dépublié, archivé, masqué par la modération ou retiré par la révocation d'un annonceur du
 *   Radar (tous effacent `published_at`) — loué, vendu, indisponible, en maintenance ou passé en privé
 *   gardent `published_at` et restent comptés après leur sortie ;
 * · un bien republié après `fin` (`publish()` réécrit `published_at` à chaque fois) ;
 * · un bien d'une agence suspendue depuis (la suspension ne date rien : ni en ligne, ni sorti) ;
 * · un bien supprimé depuis.
 * Et ce qu'elle compte à tort : un bien en ligne aujourd'hui, publié avant `fin`, mais sorti avant
 * `début` puis revenu après `fin` (`left_public_at` est effacé au retour) — un seul passage est daté.
 * La reprise de TCK-3022 a posé `left_public_at = updated_at` sur les biens loués, vendus… existants :
 * une borne haute, donc un bien sorti avant la fenêtre peut y compter s'il a été écrit depuis.
 *
 * Le contrat, le type, la période de loyer, les chambres, la surface et le lieu sont ceux
 * d'AUJOURD'HUI : seul le prix a un historique. Un bien dont le contrat ou la période de loyer a changé à
 * partir de l'instant de référence (ci-dessous) est donc ÉCARTÉ : son prix d'alors et son contrat de
 * maintenant ne vont pas ensemble. Le changement est daté par le journal d'activité (`Auditable`), gardé
 * douze mois pour un bien (`PruneActivityLog`) ; une écriture hors du modèle n'y entre pas.
 *
 * Deux biens dont le soupçon de doublon est CONFIRMÉ ({@see DuplicateSuspicion::DECISIONS_CONFIRMEES})
 * comptent une fois : le plus ancien reste.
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
 * et `sample_size` les compte. `is_published` : 10 valeurs retenues, de 3 annonceurs distincts
 * (l'agence, sinon l'auteur) — à deux, chacun déduirait à peu près les prix de l'autre.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 * LES VERSIONS
 * ────────────────────────────────────────────────────────────────────────────────────────────────
 *
 * · 1 : dix annonces par case, sans regard à l'annonceur, au doublon ni au changement de contrat ;
 * · 2 (TCK-3218, ADR-0141, amendement du 2026-12-23) : trois annonceurs, doublon confirmé compté une
 *   fois, contrat ou période changés écartés.
 *
 * Une version ne vaut que pour les mois figés ENSUITE : {@see self::figer()} ne recalcule pas un mois
 * figé par une version antérieure.
 *
 * Le Radar n'y entre pas (ADR-0077) : aucune table `radar_*` n'est lue. Un bien publié POUR un
 * annonceur du Radar (`RadarPublisher`) est une annonce en ligne sur Takussan, et compte.
 */
final class IndiceDesPrix
{
    public const METHOD_VERSION = 2;

    public const SEUIL = 10;

    /** Les annonceurs distincts qu'une case demande, en plus de ses {@see self::SEUIL} annonces. */
    public const SEUIL_ANNONCEURS = 3;

    public const FENETRE_JOURS = 90;

    public const CHAMBRES_MAX = 4;

    public const FUSEAU = 'Africa/Dakar';

    /** Le dernier jour du mois suivant où l'échantillon vaut encore pour le mois mesuré (TCK-3220). */
    public const DERNIER_JOUR_POUR_FIGER = 3;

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
     * L'échantillon ne vaut-il plus pour ce mois ? Il se reconstitue de l'état du JOUR : chaque republication et
     * chaque dépublication faites depuis la fin du mois en retirent une annonce.
     */
    public static function estTardif(CarbonImmutable $periode): bool
    {
        return now()->greaterThanOrEqualTo(self::fenetre($periode)[1]->addDays(self::DERNIER_JOUR_POUR_FIGER));
    }

    public static function estFige(CarbonImmutable $periode): bool
    {
        return MarketIndexSnapshot::query()
            ->whereDate('period', $periode->setTimezone(self::FUSEAU)->startOfMonth()->toDateString())
            ->exists();
    }

    /**
     * Fige le mois : écrit toutes ses cases dans une transaction, ou RIEN s'il en a déjà une, quelle
     * que soit sa version de méthode. Notifie IndexNow après validation, seulement si une case publiée a
     * été écrite.
     *
     * @return array{figee: bool, ecrites: int, publiees: int}
     */
    public function figer(CarbonImmutable $periode): array
    {
        $jour = $periode->setTimezone(self::FUSEAU)->startOfMonth()->toDateString();

        $resultat = DB::transaction(function () use ($periode, $jour) {
            // Deux exécutions concurrentes du même mois se sérialisent ici, jusqu'à la fin de la transaction.
            DB::select('SELECT pg_advisory_xact_lock(?)', [crc32("market-index:{$jour}")]);

            if (self::estFige($periode)) {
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
        /** @var array<string, array{0: array<string, mixed>, 1: list<float>, 2: list<string>}> $groupes */
        $groupes = [];
        foreach ($this->annonces($periode) as $a) {
            foreach ($this->clesDe($a) as $cle => $case) {
                $groupes[$cle] ??= [$case, [], []];
                $groupes[$cle][1][] = $a['valeur'];
                $groupes[$cle][2][] = $a['annonceur'];
            }
        }
        ksort($groupes);

        $cases = [];
        foreach ($groupes as [$case, $valeurs, $annonceurs]) {
            $stats = self::statistiques($valeurs);
            // Les annonceurs des valeurs RETENUES : celui d'une valeur aberrante n'est pas dans le chiffre publié.
            $retenus = array_unique(array_intersect_key($annonceurs, self::retenues($valeurs)));
            $cases[] = $case + $stats + [
                'is_published' => $stats['sample_size'] >= self::SEUIL && count($retenus) >= self::SEUIL_ANNONCEURS,
            ];
        }

        return $cases;
    }

    /**
     * Les annonces retenues de la fenêtre, à leur valeur mesurée (loyer mensuel ou prix au m²).
     *
     * @return list<array{id: int, contract: string, type_group: string, bedrooms: int|null, city_id: int|null, neighborhood_id: int|null, metric: string, valeur: float, annonceur: string}>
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
        // Le journal porte la colonne changée comme CLÉ de `attributes` (`logOnlyDirty`), sa valeur pouvant être nulle.
        $contratChange = "SELECT 1 FROM activity_log j WHERE j.subject_type = ? AND j.subject_id = properties.id AND j.event = 'updated' "
            ."AND (j.attribute_changes->'attributes'->'contract_type' IS NOT NULL OR j.attribute_changes->'attributes'->'rent_period' IS NOT NULL) "
            ."AND j.created_at >= {$instant}";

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
            ->whereRaw("NOT EXISTS ({$contratChange})", [(new Property)->getMorphClass(), $f, $f])
            ->selectRaw(
                'properties.id, properties.contract_type, properties.rent_period, properties.type, properties.bedrooms, '
                .'properties.area, properties.agency_id, properties.user_id, addresses.geo_city_id, addresses.geo_neighborhood_id, '.$prix.' AS prix',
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
                'annonceur' => $l->agency_id !== null ? "agence:{$l->agency_id}" : "auteur:{$l->user_id}",
            ];
        }

        return $this->sansDoublonConfirme($annonces);
    }

    /**
     * Une seule annonce par groupe de biens reliés par des doublons confirmés : le plus petit identifiant.
     * Seules comptent les paires dont les DEUX biens sont retenus : une copie seule en ligne reste comptée.
     *
     * @param  list<array<string, mixed>>  $annonces  par identifiant croissant
     * @return list<array<string, mixed>>
     */
    private function sansDoublonConfirme(array $annonces): array
    {
        $tete = array_combine($ids = array_column($annonces, 'id'), $ids);
        $paires = DuplicateSuspicion::query()
            ->whereIn('decision', DuplicateSuspicion::DECISIONS_CONFIRMEES)
            ->toBase()->get(['property_id', 'matched_property_id']);
        foreach ($paires as $p) {
            $a = $tete[$p->property_id] ?? null;
            $b = $tete[$p->matched_property_id] ?? null;
            if ($a !== null && $b !== null && $a !== $b) {
                foreach (array_keys($tete, max($a, $b), true) as $id) {
                    $tete[$id] = min($a, $b);
                }
            }
        }

        return array_values(array_filter($annonces, fn (array $a) => $tete[$a['id']] === $a['id']));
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
        $retenues = self::retenues($valeurs);
        sort($retenues);

        return [
            'median' => round(self::quantile($retenues, 0.5), 2),
            'q1' => round(self::quantile($retenues, 0.25), 2),
            'q3' => round(self::quantile($retenues, 0.75), 2),
            'sample_size' => count($retenues),
        ];
    }

    /**
     * Les valeurs dans `[Q1 − 1,5 IQR ; Q3 + 1,5 IQR]`, sous leur clé d'origine.
     *
     * @param  list<float|int>  $valeurs  non vide
     * @return array<int, float|int>
     */
    private static function retenues(array $valeurs): array
    {
        $tries = $valeurs;
        sort($tries);
        $q1 = self::quantile($tries, 0.25);
        $q3 = self::quantile($tries, 0.75);
        $ecart = 1.5 * ($q3 - $q1);

        return array_filter($valeurs, fn ($v) => $v >= $q1 - $ecart && $v <= $q3 + $ecart);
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
