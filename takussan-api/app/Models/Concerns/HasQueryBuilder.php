<?php

namespace App\Models\Concerns;

use App\Http\Filters\ExactIdentifierFilter;
use App\Http\Filters\RangeFilter;
use App\Http\Filters\TypedExactFilter;
use App\Sorts\SearchRelevanceSort;
use App\Support\CaseInsensitive;
use App\Support\Http\ParametreUnique;
use App\Support\Query\DepartageQueryBuilder;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Laravel\Scout\Searchable;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\AllowedInclude;
use Spatie\QueryBuilder\AllowedSort;
use Spatie\QueryBuilder\QueryBuilder;

trait HasQueryBuilder
{
    /**
     * TCK-281 — plafond d'ids ramenés de Scout par `filter[search]`.
     *
     * C'EST UN PLAFOND, ET IL ÉCHOUE EN SILENCE : Meilisearch rend au plus
     * `SEARCH_ID_CAP` ids GLOBAUX, toutes agences confondues, AVANT
     * l'intersection avec le scope tenant du contrôleur. Une correspondance
     * appartenant à l'agence de l'appelant mais classée au-delà de ce rang
     * global disparaît sans message ni compteur tronqué. Le plafond tient à
     * l'échelle actuelle ; il se dégradera d'abord pour les grosses agences.
     */
    protected const SEARCH_ID_CAP = 5000;

    /**
     * TCK-281 — ids Scout de la dernière recherche `filter[search]`, DANS
     * L'ORDRE DE PERTINENCE rendu par Meilisearch, indexés par classe.
     *
     * Le `whereIn` qui compose Scout et Eloquent perd cet ordre ; le conserver
     * ici est ce qui permet à {@see self::defaultSortsWithRelevance()} de le
     * restituer côté SQL. Clé = classe du modèle, parce qu'une propriété
     * statique de trait appartient à la classe QUI UTILISE le trait :
     * `AbstractModel` la porte pour ses 68 descendants, qui partagent donc le
     * même emplacement.
     *
     * @var array<class-string, array<int,int|string>>
     */
    protected static array $searchRelevanceIds = [];

    /**
     * TCK-578 (ADR-0008, amendement du 2026-11-16) — le rang SQL de la dernière recherche
     * `filter[search]` servie PAR LA BASE ({@see self::rechercheParLaBase()}), indexé par classe :
     * `[expression, liaisons]`, rejoué par {@see self::defaultSortsWithRelevance()}.
     *
     * @var array<class-string, array{0: string, 1: array<int, mixed>}>
     */
    protected static array $searchRelevanceSql = [];

    /**
     * Plafond de `per_page` — le même que `PropertySearchService`.
     */
    public const PER_PAGE_MAX = 100;

    /**
     * La taille de page d'un `->paginate()` sans argument : le `per_page` de la requête HTTP,
     * borné à [1, PER_PAGE_MAX], sinon le défaut du modèle.
     *
     * Relevé le 2026-09-16 : `docs/spatie-query-builder.md` promet `?per_page=50`, le front
     * l'envoie partout, et vingt-deux contrôleurs appellent `->paginate()` nu — l'API rendait
     * 15 lignes à tous (kanban plafonné à 15 par colonne, sélecteur de densité sans effet,
     * listes « des 100 premiers » tronquées). Le poser ici le corrige pour toutes les listes
     * construites sur ce trait, sans toucher les contrôleurs ; un `paginate($n)` explicite
     * n'appelle pas cette méthode et garde la main.
     *
     * Une valeur absente, non numérique ou < 1 rend le défaut : c'est une requête mal formée,
     * pas une demande de page d'une ligne.
     */
    public function getPerPage()
    {
        $demande = app()->bound('request') ? request()->query('per_page') : null;

        if (is_numeric($demande) && (int) $demande >= 1) {
            return min((int) $demande, self::PER_PAGE_MAX);
        }

        return parent::getPerPage();
    }

    /**
     * Returns a spatie QueryBuilder pre-configured with the model's allowed
     * filters, sorts, includes and fields. Accepts an optional base query so
     * callers can apply access-control constraints before handing off to spatie.
     *
     * @param  Builder<static>|null  $baseQuery
     */
    public static function buildQuery(?Builder $baseQuery = null, ?Request $request = null): QueryBuilder
    {
        $subject = $baseQuery ?? static::class;

        // `allowedFields` MUST be called before `allowedIncludes`: spatie's
        // include resolver calls `getRequestedFieldsForRelatedTable()` and
        // throws `UnknownIncludedFieldsQuery` if `allowedFields` hasn't been
        // configured yet (it checks `$this->allowedFields instanceof Collection`).
        //
        // TCK-1296 (P118.02) — `DepartageQueryBuilder` ajoute la clé primaire en dernier tri avant
        // `paginate()` : sans elle, une clé de tri partagée rend des lignes deux fois et d'autres
        // jamais d'une page à l'autre.
        return DepartageQueryBuilder::for($subject, $request)
            ->allowedFilters(...static::getAllowedQueryFilters())
            ->allowedFields(...static::getAllAllowedQueryFields())
            ->allowedSorts(...(static::$requestSortable ?? []), ...static::customQuerySorts())
            ->allowedIncludes(...static::getAllowedQueryIncludes());
    }

    /**
     * Public accessor for `$queryFields` so sibling models can introspect each
     * other's whitelists when wiring up nested `fields[<related_table>]=…`
     * support.
     *
     * @return array<int,string>
     */
    public static function getOwnQueryFields(): array
    {
        return static::$queryFields ?? [];
    }

    /**
     * Builds the full allowed-fields list: own columns + nested
     * `<related_table>.<col>` entries derived from each loadable relation's
     * `$queryFields`. Without the nested entries, a request like
     * `fields[properties]=id,title&include=property` would pass the
     * `UnknownIncludedFieldsQuery` check (allowedFields is set) but then
     * fail `ensureAllFieldsExist()` with `InvalidFieldQuery` because
     * `properties.id` isn't in the parent's allowedFields.
     *
     * @return array<int,string>
     */
    protected static function getAllAllowedQueryFields(): array
    {
        $own = static::$queryFields ?? [];

        $nested = [];
        foreach (static::$requestLoadable ?? [] as $relationName) {
            try {
                $instance = new static;
                if (! method_exists($instance, $relationName)) {
                    continue;
                }
                $related = $instance->{$relationName}()->getRelated();
            } catch (\Throwable) {
                continue;
            }

            $relatedClass = $related::class;
            if (! method_exists($relatedClass, 'getOwnQueryFields')) {
                continue;
            }

            $tableName = $related->getTable();
            foreach ($relatedClass::getOwnQueryFields() as $field) {
                $nested[] = "{$tableName}.{$field}";
            }
        }

        return array_values(array_unique([...$own, ...$nested]));
    }

    /**
     * TCK-281 — les tris par défaut d'un endpoint de liste, PERTINENCE EN
     * TÊTE quand la requête courante porte un `filter[search]` servi par
     * Meilisearch.
     *
     * À appeler APRÈS `buildQuery()`, qui est ce qui interroge Scout et
     * mémorise l'ordre des ids. Le résultat se passe à `defaultSorts()` et non
     * à `allowedSorts()` : `defaultSorts()` ne fait rien dès qu'un `sort=`
     * explicite est présent, donc un tri demandé par le client reste souverain
     * (AC4) et la pertinence ne s'applique qu'à défaut.
     *
     * Relevé de back-3 (2026-11-13) — un tri par défaut en CHAÎNE devient `AllowedSort::field()` chez
     * spatie, jamais le tri personnalisé du même nom : `'-priority'` triait la priorité comme du texte
     * à côté d'un `sort=-priority` par rang. Une colonne à tri personnalisé passe donc ici son
     * `AllowedSort` (`'-nom'` pour l'ordre décroissant), comme `MaintenanceRequest::triParDefaut()`.
     *
     * @param  AllowedSort|string  ...$fallback  Les tris à appliquer hors recherche.
     * @return array<int, AllowedSort|string>
     */
    public static function defaultSortsWithRelevance(AllowedSort|string ...$fallback): array
    {
        // TCK-578 — une recherche servie par la base porte son rang en SQL (la référence exacte en tête).
        if (($rang = static::$searchRelevanceSql[static::class] ?? null) !== null) {
            [$expression, $liaisons] = $rang;

            return [
                AllowedSort::callback('search_relevance', fn (Builder $q) => $q->orderByRaw($expression, $liaisons)),
                ...$fallback,
            ];
        }

        $ids = static::$searchRelevanceIds[static::class] ?? null;

        // Moins de deux résultats : il n'y a pas d'ordre à restituer, et on
        // évite d'écrire un `CASE` inutile dans le SQL.
        if ($ids === null || count($ids) < 2 || ! SearchRelevanceSort::supports($ids)) {
            return $fallback;
        }

        return [
            AllowedSort::custom('search_relevance', new SearchRelevanceSort($ids)),
            ...$fallback,
        ];
    }

    /** @return array<int, AllowedFilter> */
    protected static function getAllowedQueryFilters(): array
    {
        // L'ordre de pertinence n'appartient qu'à la requête en cours : le
        // reposer ici évite qu'un `buildQuery()` sans recherche hérite de
        // l'ordre du précédent (même processus : Octane, jobs, tests).
        unset(static::$searchRelevanceIds[static::class], static::$searchRelevanceSql[static::class]);

        // Une colonne d'identifiant refuse en 400 une valeur non entière : PostgreSQL en ferait
        // une 500 (`ExactIdentifierFilter`).
        // TCK-1411 (P151.03) — une colonne typée qui ne se reconnaît pas à son nom se déclare dans
        // `$requestFilterableTypes` : identifiant (400), entier ou booléen (422, `TypedExactFilter`).
        $types = static::$requestFilterableTypes ?? [];
        $exact = array_map(
            fn (string $field) => match (true) {
                ExactIdentifierFilter::garde($field),
                ($types[$field] ?? null) === TypedExactFilter::IDENTIFIANT => AllowedFilter::custom($field, new ExactIdentifierFilter),
                isset($types[$field]) => AllowedFilter::custom($field, new TypedExactFilter($types[$field])),
                default => AllowedFilter::exact($field),
            },
            static::$requestFilterable ?? []
        );

        $partial = array_map(
            fn (string $field) => AllowedFilter::partial($field),
            static::$requestFilterablePartial ?? []
        );

        $range = [];
        foreach (static::$requestRangeFilters ?? [] as $field) {
            $range[] = AllowedFilter::custom("{$field}_min", new RangeFilter($field, 'min'));
            $range[] = AllowedFilter::custom("{$field}_max", new RangeFilter($field, 'max'));
        }

        $search = [];
        if (! empty(static::$requestSearchFields ?? [])) {
            $fields = static::$requestSearchFields;
            $search[] = AllowedFilter::callback('search', function (Builder $q, mixed $value) use ($fields) {
                // P216.05 (TCK-2244, ADR-0075) — `filter[search][]=…` vaut une recherche absente.
                $value = ParametreUnique::valeur($value) ?? '';
                if (trim($value) === '') {
                    return;
                }
                // TCK-3551 (P301.05) — hors UTF-8, rien n'est trouvé (la règle de `BookingSearch`) : le client du
                // moteur ne sait pas l'encoder en JSON, et rendait 500.
                if (! mb_check_encoding($value, 'UTF-8')) {
                    $q->whereRaw('1 = 0');

                    return;
                }

                $model = $q->getModel();

                // TCK-280 — Searchable models go through Scout/Meilisearch
                // (typo-tolerant, relevance-ranked). The resulting whereIn
                // composes with any access-control scope already applied to
                // the query, so tenant isolation is preserved. Non-Searchable
                // models keep the SQL LIKE fallback.
                //
                // TCK-326 — ce bloc était inline plutôt que délégué à
                // `BaseModelTrait::scopeWithSearch()`, parce que
                // `HasQueryBuilder` sert aussi des modèles sans ce trait
                // (`User`). Ce scope-là n'existe plus : il n'avait aucun
                // appelant hors du test qui le testait, et il PERDAIT l'ordre
                // de pertinence que les lignes ci-dessous restituent. C'est
                // désormais le SEUL chemin de recherche du backend, et
                // `scripts/check-filtering-single-mechanism.mjs` (contrôle D)
                // refuse d'en voir réapparaître un second, y compris sous un
                // autre nom.
                //
                // TCK-578 (ADR-0008, amendement du 2026-11-16) — un modèle dont l'index ne peut pas
                // contenir ce que la console liste ({@see self::rechercheParLaBase()}) cherche en SQL :
                // l'index des biens est PUBLIC, un brouillon n'y entre jamais.
                if (in_array(Searchable::class, class_uses_recursive($model), true) && ! static::rechercheParLaBase()) {
                    // TCK-1009 (P59.01) — `keys()` ne lit que la clé de chaque hit : sans
                    // projection, le moteur rendait le document entier de chaque
                    // correspondance, jusqu'à SEARCH_ID_CAP (≈ 6 Mo pour 5 000 biens).
                    $ids = $model::search($value)
                        ->options(['attributesToRetrieve' => [$model->getScoutKeyName()]])
                        ->take(static::SEARCH_ID_CAP)
                        ->keys()
                        ->all();
                    $q->whereIn($model->getQualifiedKeyName(), $ids);

                    // TCK-281 — `whereIn` ne dit rien de l'ordre. On mémorise
                    // le classement de Meilisearch pour que le contrôleur
                    // puisse le restituer via `defaultSortsWithRelevance()` —
                    // sans quoi le `defaultSort('-created_at')` rendrait la
                    // recherche tolérante aux fautes mais classée par date,
                    // c'est-à-dire la moitié de ce qu'AC1 promet.
                    static::$searchRelevanceIds[$model::class] = $ids;

                    return;
                }

                // TCK-1840 (P186.02) — le repli SQL replie la casse et prend `%` et `_` au pied de la
                // lettre, comme les recherches de TCK-600 (piège n° 9 du CLAUDE.md de l'API).
                $motif = '%'.addcslashes(CaseInsensitive::fold($value), '\\%_').'%';
                $q->where(function (Builder $inner) use ($fields, $motif, $value) {
                    foreach ($fields as $field) {
                        $inner->orWhereRaw(CaseInsensitive::sql($field).' like ?', [$motif]);
                    }
                    // TCK-2772 — dans le MÊME groupe `OR` : une clause posée hors de lui sortirait
                    // du périmètre que la requête de base impose (l'agence, par exemple).
                    static::extraSearchClauses($inner, $motif, $value);
                });
                if (($rang = static::rangDeRechercheSql(trim($value), $motif)) !== null) {
                    static::$searchRelevanceSql[static::class] = $rang;
                }
                // TCK-1401 (P151.01) — texte libre : sans délimiteur, spatie découpe « Diop, Awa » en tableau.
            })->delimiter('');
        }

        // TCK-147 — extension point for callback filters that aren't tied to a
        // column (e.g. spatie role membership). Models override
        // `customQueryFilters()` to return additional `AllowedFilter` instances.
        $custom = static::customQueryFilters();

        return array_merge($exact, $partial, $range, $search, $custom);
    }

    /**
     * TCK-2772 — des clauses de recherche que `$requestSearchFields` ne peut pas porter : une colonne
     * d'un autre modèle (par `orWhereHas`/`orWhereExists`), une clé d'une colonne JSON. Appelée DANS le
     * groupe `OR` du repli SQL de `filter[search]`, avec le motif déjà replié et échappé (`%…%`) et la
     * valeur brute. Chaque clause s'écrit en `orWhere…`. Défaut : aucune.
     */
    protected static function extraSearchClauses(Builder $inner, string $motif, string $valeur): void {}

    /**
     * TCK-578 (ADR-0008, amendement du 2026-11-16) — `true` : `filter[search]` passe par le repli SQL
     * même si le modèle est `Searchable`, parce que son index ne contient pas tout ce que les listes
     * de `buildQuery()` rendent. Le prix est assumé : ni tolérance aux fautes ni pertinence du moteur,
     * comme les consoles super-admin (TCK-281). Défaut : le moteur.
     */
    protected static function rechercheParLaBase(): bool
    {
        return false;
    }

    /**
     * TCK-578 — le rang d'une recherche servie par le repli SQL, `[expression, liaisons]` à trier en
     * ordre croissant ; `null` : aucun rang (l'ordre par défaut de l'appelant). Reçoit la valeur
     * brute (rognée) et le motif `%…%` déjà replié et échappé.
     *
     * @return array{0: string, 1: array<int, mixed>}|null
     */
    protected static function rangDeRechercheSql(string $valeur, string $motif): ?array
    {
        return null;
    }

    /**
     * Override on a model to add filters that don't fit the exact/partial/range
     * shape (e.g. `AllowedFilter::callback('role', ...)`). Default: none.
     *
     * @return array<int, AllowedFilter>
     */
    protected static function customQueryFilters(): array
    {
        return [];
    }

    /**
     * TCK-1302 (P134.03) — les tris qui ne sont pas une colonne brute (un rang d'enum, par exemple),
     * à côté de `$requestSortable`. Une propriété statique ne peut pas porter d'objet : le modèle
     * les rend ici. Un nom ne s'y déclare qu'une fois, et pas aussi dans `$requestSortable` : spatie
     * retiendrait le premier. Défaut : aucun.
     *
     * @return array<int, AllowedSort>
     */
    protected static function customQuerySorts(): array
    {
        return [];
    }

    /**
     * Les relations qu'une requête peut charger par `include=` : la seule liste de noms qu'un lecteur
     * de la requête peut traiter comme des relations (vérification adverse de abfa84589 — un nom
     * d'include venu de l'URL n'appelle jamais une méthode du modèle qui n'y figure pas).
     *
     * @return list<string>
     */
    public static function getRequestLoadable(): array
    {
        return array_values(static::$requestLoadable ?? []);
    }

    /** @return array<int, AllowedInclude> */
    protected static function getAllowedQueryIncludes(): array
    {
        $relations = array_map(
            fn (string $rel) => AllowedInclude::relationship($rel),
            static::$requestLoadable ?? []
        );

        $counts = array_map(
            fn (string $rel) => AllowedInclude::count("{$rel}Count", $rel),
            static::$requestCountable ?? []
        );

        return array_merge($relations, $counts);
    }
}
