<?php

namespace App\Services\Model;

use App\Models\Property;
use App\Models\SavedSearch;
use App\Models\User;
use App\Services\Search\PropertySearchService;
use App\Support\DistanceHaversine;
use App\Support\Logging\SafeExceptionContext;
use App\Support\SavedSearchCriteria;
use Carbon\CarbonInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Log;
use Throwable;

class SearchService
{
    /** @param array<string,mixed> $filters */
    public function search(array $filters, ?User $user = null): LengthAwarePaginator
    {
        $query = Property::query()->with('address');

        // Public-only unless authenticated
        if ($user === null || ! $user->agitEnConsole()) {
            $query->public();
        }

        $stringFilters = ['contract_type', 'status', 'currency', 'title_type'];
        foreach ($stringFilters as $field) {
            if (! empty($filters[$field])) {
                $query->where($field, $filters[$field]);
            }
        }

        // TCK-508 — les clés MULTI-VALUÉES du front (`type`, `condition`). Il les
        // enregistre telles que sa table de filtres les lit — un TABLEAU
        // (`['house', 'apartment']`) — et l'URL les porte en liste à virgules : les
        // deux formes valent, OU entre les valeurs, comme
        // `GET /api/public/properties/search`.
        //
        // ⚠ Jamais dans `$stringFilters` : `where($col, [...])` ne lève pas, il lie
        // le PREMIER élément seul (mesuré : `where "type" = ?` avec `["villa"]`). Une
        // recherche « maison + appartement » n'alertait que sur les maisons.
        foreach (['type', 'condition'] as $field) {
            if (! empty($filters[$field])) {
                $valeurs = is_array($filters[$field]) ? $filters[$field] : explode(',', (string) $filters[$field]);
                $query->whereIn($field, array_map('trim', $valeurs));
            }
        }

        if (! empty($filters['min_price'])) {
            $query->where('price', '>=', $filters['min_price']);
        }
        if (! empty($filters['max_price'])) {
            $query->where('price', '<=', $filters['max_price']);
        }
        if (! empty($filters['min_area'])) {
            $query->where('area', '>=', $filters['min_area']);
        }
        if (! empty($filters['bedrooms'])) {
            $query->where('bedrooms', '>=', $filters['bedrooms']);
        }
        if (! empty($filters['city'])) {
            $query->whereHas('address', fn ($q) => $q->where('city', 'like', '%'.$filters['city'].'%'));
        }
        if (isset($filters['furnished'])) {
            $query->where('furnished', $filters['furnished']);
        }

        // TCK-350 — borne temporelle des alertes de recherche sauvegardée.
        //
        // ⚠ CETTE CLÉ N'EST PAS UN CRITÈRE D'UTILISATEUR, et elle n'a qu'un
        // seul alimentateur légitime : l'argument `$publieApres` de
        // `getMatchingProperties()`, qui la pose dans un tableau LOCAL. Elle
        // n'est jamais lue depuis `SavedSearch.criteria` — cf. le `unset()`
        // explicite là-bas, et la décision d'étape 0 du ticket.
        //
        // Le filtre vit ICI, dans la requête, et non dans un tri-après-coup
        // côté job : une recherche large rendrait sinon une première page
        // entièrement composée de biens déjà notifiés, et tairait la nouveauté
        // classée plus loin.
        if (! empty($filters['published_after'])) {
            $query->where('published_at', '>', $filters['published_after']);
        }

        // Tag-based filtering
        if (! empty($filters['tags'])) {
            $tags = is_array($filters['tags']) ? $filters['tags'] : explode(',', $filters['tags']);
            $query->whereHas('tags', fn ($q) => $q->whereIn('tags.name', $tags));
        }

        // Rectangle geographique (ADR-0023, chemin 3).
        //
        // ⚠ `is_numeric` et non `! empty` : `empty('0')` est VRAI, et une borne
        // a 0 est une latitude ou une longitude parfaitement valide. La garde
        // d'origine faisait disparaitre le filtre en silence sur l'equateur ou
        // sur le meridien de Greenwich (TCK-346).
        if ($this->aQuatreBornes($filters)) {
            $query->whereHas('address', function ($q) use ($filters) {
                $q->whereBetween('latitude', [$filters['lat_min'], $filters['lat_max']])
                    ->whereBetween('longitude', [$filters['lng_min'], $filters['lng_max']]);
            });
        }

        // Rayon autour d'un point, en KILOMETRES — meme nom et meme unite que
        // `GET /api/public/properties/search` (ADR-0023), pour que la
        // convergence future soit un changement de moteur et non de contrat.
        //
        // ⚠ L'expression haversine vit dans `App\Support\DistanceHaversine`, et
        // PAS ici : `GET /api/public/properties/map` l'emploie aussi. Deux copies
        // dont une seule porterait le clamp `LEAST/GREATEST`, c'est exactement le
        // defaut que TCK-346 a paye (cf. le docblock de la classe).
        if ($this->aUnPointEtUnRayon($filters)) {
            $lat = (float) $filters['lat'];
            $lng = (float) $filters['lng'];
            $radius = (float) $filters['radius_km'];
            $query->whereHas(
                'address',
                fn ($q) => DistanceHaversine::restreindreAuRayonKm($q, $lat, $lng, $radius)
            );
        }

        $sort = $filters['sort'] ?? 'published_at';
        $direction = ($filters['direction'] ?? 'desc') === 'asc' ? 'asc' : 'desc';
        $allowedSorts = ['price', 'area', 'published_at', 'created_at'];
        if (in_array($sort, $allowedSorts, true)) {
            $query->orderBy($sort, $direction);
        }

        return $query->paginate((int) ($filters['per_page'] ?? 20));
    }

    /** @param array<string,mixed> $criteria */
    public function saveSearch(User $user, array $criteria): SavedSearch
    {
        return SavedSearch::create([
            'user_id' => $user->id,
            'name' => $criteria['name'] ?? 'Recherche sauvegardée',
            'criteria' => $criteria,
            'notification_frequency' => $criteria['notification_frequency'] ?? 'daily',
            'is_active' => true,
            // TCK-615 — la première alerte ne porte que ce qui est publié après la création.
            'last_notified_at' => now(),
        ]);
    }

    /**
     * Les quatre bornes du rectangle sont fournies et numeriques.
     *
     * @param  array<string,mixed>  $filters
     */
    private function aQuatreBornes(array $filters): bool
    {
        foreach (['lat_min', 'lat_max', 'lng_min', 'lng_max'] as $cle) {
            if (! isset($filters[$cle]) || ! is_numeric($filters[$cle])) {
                return false;
            }
        }

        return true;
    }

    /**
     * Un point d'origine complet ET un rayon strictement positif.
     *
     * @param  array<string,mixed>  $filters
     */
    private function aUnPointEtUnRayon(array $filters): bool
    {
        return isset($filters['lat'], $filters['lng'], $filters['radius_km'])
            && is_numeric($filters['lat'])
            && is_numeric($filters['lng'])
            && is_numeric($filters['radius_km'])
            && (float) $filters['radius_km'] > 0;
    }

    /**
     * Les biens que cette recherche sauvegardée capte, publiés dans `]$publieApres, $jusqua]`.
     *
     * TCK-599 (ADR-0050 §1) — ce n'est plus ce service-ci qui cherche : il lisait `min_price`,
     * `max_price`, `min_area`, `city`, quand le front écrit `price_min`, `price_max`, `area_min`,
     * `location`, `q`… — onze clés sur vingt-deux étaient ignorées, et l'alerte prévenait de biens
     * que la personne n'avait pas demandés. La recherche passe désormais par le moteur de
     * `/properties` ({@see PropertySearchService::alertMatches()}), qui parle le vocabulaire écrit,
     * sans le repli d'ADR-0024. `search()` ci-dessus n'a plus d'appelant de production.
     *
     * ⚠ Les bornes restent des ARGUMENTS, jamais des clés de `criteria` (TCK-350) :
     * `SavedSearchCriteria::toSearchParams()` ne transmet que le vocabulaire fermé, une clé de
     * contrôle qu'une ligne porterait encore n'atteint donc jamais le moteur.
     *
     * @return array{properties: Collection<int,Property>, total: int}
     */
    public function getMatchingProperties(
        SavedSearch $search,
        ?CarbonInterface $publieApres = null,
        ?CarbonInterface $jusqua = null,
    ): array {
        return app(PropertySearchService::class)->alertMatches(
            SavedSearchCriteria::toSearchParams($search->criteria ?? []),
            $publieApres,
            $jusqua ?? now(),
        );
    }

    /**
     * TCK-2470 (décision du porteur, 2026-11-04) — le nombre de biens publics que cette recherche sauvegardée trouve
     * maintenant : le total du même moteur que l'alerte ({@see PropertySearchService::alertMatches()}), sans fenêtre de
     * publication, et sans recharger un seul bien (`hitsPerPage: 0`, le moteur ne rend que `totalHits`). C'est ce qu'écrit
     * `saved_searches.results_count`, que les cibles de la demande du Radar lisent (`results_count = 0` : une demande sans
     * résultat).
     */
    public function countMatchingProperties(SavedSearch $search): int
    {
        return app(PropertySearchService::class)->alertMatches(
            SavedSearchCriteria::toSearchParams($search->criteria ?? []),
            null,
            now(),
            0,
        )['total'];
    }

    /**
     * Écrit `results_count` s'il a changé, sans toucher `updated_at` (un compte n'est pas une modification de la recherche).
     * Un échec du moteur laisse le compte précédent et ne remonte pas : le passage suivant recompte.
     */
    public function refreshResultsCount(SavedSearch $search, ?int $known = null): void
    {
        try {
            $total = $known ?? $this->countMatchingProperties($search);
        } catch (Throwable $e) {
            Log::warning('saved_search.count_failed', ['saved_search_id' => $search->id] + Arr::except(SafeExceptionContext::of($e), ['message']));

            return;
        }
        if ($total !== (int) $search->results_count) {
            SavedSearch::query()->whereKey($search->getKey())->toBase()->update(['results_count' => $total]);
            $search->setAttribute('results_count', $total)->syncOriginalAttribute('results_count');
        }
    }
}
