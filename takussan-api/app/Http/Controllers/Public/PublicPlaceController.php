<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Base\Controller;
use App\Http\Resources\PlaceTextResource;
use App\Models\Agency;
use App\Models\Enums\ReferentialStatus;
use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\PlaceText;
use App\Services\Places\CompteursDuLieu;
use App\Services\Places\IndexationDuLieu;
use App\Services\Places\SlugPublicDeLieu;
use App\Services\Seo\IndexNow;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3026 (ADR-0141 § 1, § 2, § 5) — les pages de lieu du site public : une ville, un quartier,
 * et l'énumération des lieux et facettes indexables pour le sitemap.
 *
 * GET /api/public/places                         → `index`
 * GET /api/public/places/{city}                  → `show`
 * GET /api/public/places/{city}/{neighborhood}   → `show`
 *
 * - Un quartier en attente ou refusé : 404. Un quartier fusionné dans un quartier approuvé : 200,
 *   le corps de la CIBLE et `canonical` (le front redirige en 301).
 * - Le texte servi est PUBLIÉ (`PlaceText::scopePublie`), dans la langue de la requête
 *   (`SetLocaleMiddleware`), `wo` et toute langue sans texte recevant le `fr`. Il n'est jamais mis
 *   en cache : une publication se voit à la requête suivante. Seuls les compteurs et les agences le
 *   sont, cinq minutes ({@see CompteursDuLieu::TTL}).
 * - Aucun `cache.headers` : le corps varie avec `Accept-Language`, et `cache.headers` n'émet pas de
 *   `Vary` ; l'appelant est le serveur Next, qui n'émet pas d'`If-None-Match` (cf. `properties/sitemap`).
 */
class PublicPlaceController extends Controller
{
    /** Les agences actives d'un lieu, au plus (ticket : 12). */
    public const AGENCES_MAX = 12;

    public function __construct(
        private readonly SlugPublicDeLieu $slugs,
        private readonly CompteursDuLieu $compteurs,
    ) {}

    public function show(string $city, ?string $neighborhood = null): JsonResponse
    {
        $ville = $this->slugs->ville($city);
        abort_if($ville === null, 404);

        if ($neighborhood === null) {
            return $this->json(['data' => $this->lieu($ville, $ville, null)]);
        }

        $quartier = $this->slugs->quartier($ville, $neighborhood);
        abort_if($quartier === null, 404);

        [$etat, $servi] = $this->slugs->etatDuQuartier($quartier);
        abort_if($etat === 'absent' || $servi === null, 404);

        $canonical = $etat === 'canonical'
            ? ['city' => $this->slugs->deLaVille($ville), 'neighborhood' => $this->slugs->duQuartier($servi)]
            : null;

        return $this->json(['data' => $this->lieu($servi, $ville, $canonical)]);
    }

    /**
     * Les lieux indexables (texte publié OU ≥ 3 annonces) et, pour chacun, ses facettes indexables
     * (≥ 5 annonces), avec `lastmod` = max(`updated_at` des textes publiés, des annonces en ligne).
     * Un lieu sous les deux seuils n'y figure pas ; une facette sous 5 non plus. `indexable_locales` (TCK-3124) :
     * les langues où la page DU LIEU se déclare indexable ; un texte `en` seul ne sert que `/en`.
     */
    public function index(): JsonResponse
    {
        $parVille = Cache::remember('places:counts:all:geo_city_id', CompteursDuLieu::TTL, fn () => $this->compteurs->parLieu('geo_city_id'));
        $parQuartier = Cache::remember('places:counts:all:geo_neighborhood_id', CompteursDuLieu::TTL, fn () => $this->compteurs->parLieu('geo_neighborhood_id'));

        $textes = PlaceText::query()->publie()
            ->groupBy('place_type', 'place_id')
            ->toBase()
            ->get(['place_type', 'place_id', DB::raw('max(updated_at) as derniere'), DB::raw('array_to_json(array_agg(DISTINCT locale ORDER BY locale)) as langues')])
            ->groupBy('place_type')
            ->map(fn ($lignes) => $lignes->keyBy(fn ($l) => (int) $l->place_id));

        $textesVille = $textes->get(PlaceText::TYPE_CITY, collect());
        $textesQuartier = $textes->get(PlaceText::TYPE_NEIGHBORHOOD, collect());

        $data = [];

        $idsVilles = array_values(array_unique([...array_keys($parVille), ...$textesVille->keys()->all()]));
        $villes = GeoCity::query()->whereIn('id', $idsVilles)->orderBy('id')->get()->keyBy('id');
        foreach ($villes as $id => $ville) {
            $entree = $this->entreeDuSitemap($parVille[$id] ?? CompteursDuLieu::vide(), $textesVille->get($id), [
                'type' => 'city',
                'city' => $this->slugs->deLaVille($ville),
                'neighborhood' => null,
            ]);
            if ($entree !== null) {
                $data[] = $entree;
            }
        }

        $idsQuartiers = array_values(array_unique([...array_keys($parQuartier), ...$textesQuartier->keys()->all()]));
        $quartiers = GeoNeighborhood::query()
            ->whereIn('id', $idsQuartiers)
            ->where('status', ReferentialStatus::Approved->value)
            ->whereNull('merged_into_id')
            ->with('city')
            ->orderBy('id')
            ->get();
        foreach ($quartiers as $quartier) {
            $id = (int) $quartier->id;
            $entree = $this->entreeDuSitemap($parQuartier[$id] ?? CompteursDuLieu::vide(), $textesQuartier->get($id), [
                'type' => 'neighborhood',
                'city' => $this->slugs->deLaVille($quartier->city),
                'neighborhood' => $this->slugs->duQuartier($quartier),
            ]);
            if ($entree !== null) {
                $data[] = $entree;
            }
        }

        return $this->json(['data' => $data]);
    }

    /** @param  array{type: string, city: string, neighborhood: string|null}  $identite */
    private function entreeDuSitemap(array $compteurs, ?object $texte, array $identite): ?array
    {
        $ecrites = $texte !== null ? json_decode((string) $texte->langues, true) : [];
        $indexables = array_values(array_filter(
            IndexNow::LANGUES,
            fn (string $langue) => IndexationDuLieu::lieuIndexable(array_intersect(PlaceText::localesServant($langue), $ecrites) !== [], $compteurs),
        ));
        if ($indexables === []) {
            return null;
        }

        $dates = array_filter([
            $texte?->derniere !== null ? CarbonImmutable::parse($texte->derniere) : null,
            $compteurs['last_listing_at'] !== null ? CarbonImmutable::parse($compteurs['last_listing_at']) : null,
        ]);

        return $identite + [
            'text_locales' => $ecrites,
            'indexable_locales' => $indexables,
            'listings_count' => $compteurs['total'],
            'lastmod' => $this->instant($dates === [] ? null : max($dates)),
            'indexable_facets' => IndexationDuLieu::facettes($compteurs),
        ];
    }

    /** @param  array{city: string, neighborhood: string}|null  $canonical */
    private function lieu(GeoCity|GeoNeighborhood $lieu, GeoCity $ville, ?array $canonical): array
    {
        $ville->loadMissing('region');
        $estVille = $lieu instanceof GeoCity;
        $texte = PlaceText::serviPour($lieu, app()->getLocale());
        $compteurs = $this->compteurs->du($lieu);

        return [
            'type' => $estVille ? 'city' : 'neighborhood',
            'id' => $lieu->getKey(),
            'name' => $lieu->name,
            'slug' => $estVille ? $this->slugs->deLaVille($lieu) : $this->slugs->duQuartier($lieu),
            'city' => $estVille ? null : ['name' => $ville->name, 'slug' => $this->slugs->deLaVille($ville)],
            'region' => ['name' => $ville->region->name, 'slug' => $ville->region->slug],
            'latitude' => $lieu->latitude !== null ? (float) $lieu->latitude : null,
            'longitude' => $lieu->longitude !== null ? (float) $lieu->longitude : null,
            // ADR-0109 : seul un quartier porte une photo ; le référentiel n'en donne aucune aux villes.
            'photo' => $estVille ? null : $lieu->cover_url,
            'counts' => ['total' => $compteurs['total'], 'contracts' => $compteurs['contracts']],
            'indexable' => IndexationDuLieu::lieuIndexable($texte !== null, $compteurs),
            'indexable_facets' => IndexationDuLieu::facettes($compteurs),
            'text' => $texte !== null ? (new PlaceTextResource($texte))->resolve() : null,
            'neighborhoods' => $estVille ? $this->quartiersDe($lieu) : null,
            'agencies' => $this->agencesDu($lieu),
            'canonical' => $canonical,
        ];
    }

    /** Les quartiers approuvés de la ville, avec leurs compteurs : les plus fournis d'abord. */
    private function quartiersDe(GeoCity $ville): array
    {
        $quartiers = GeoNeighborhood::query()
            ->where('geo_city_id', $ville->getKey())
            ->where('status', ReferentialStatus::Approved->value)
            ->whereNull('merged_into_id')
            ->with('media')
            ->get();
        $ids = $quartiers->map(fn (GeoNeighborhood $q) => (int) $q->id)->all();

        $compteurs = Cache::remember("places:counts:neighborhoods-of:{$ville->getKey()}", CompteursDuLieu::TTL, fn () => $this->compteurs->parLieu('geo_neighborhood_id', $ids));
        $avecTexte = PlaceText::query()->publie()
            ->where('place_type', PlaceText::TYPE_NEIGHBORHOOD)
            ->whereIn('place_id', $ids)
            ->whereIn('locale', PlaceText::localesServant(app()->getLocale()))
            ->distinct()
            ->pluck('place_id')
            ->map(fn ($id) => (int) $id)
            ->flip();

        return $quartiers
            ->map(function (GeoNeighborhood $q) use ($compteurs, $avecTexte) {
                $c = $compteurs[(int) $q->id] ?? CompteursDuLieu::vide();

                return [
                    'id' => $q->id,
                    'name' => $q->name,
                    'slug' => $this->slugs->duQuartier($q),
                    'photo' => $q->cover_url,
                    'counts' => ['total' => $c['total'], 'contracts' => $c['contracts']],
                    'indexable' => IndexationDuLieu::lieuIndexable($avecTexte->has((int) $q->id), $c),
                ];
            })
            ->sortBy([['counts.total', 'desc'], ['name', 'asc']])
            ->values()
            ->all();
    }

    /**
     * Les agences actives du lieu : celles de l'annuaire public (`agencesDeLAnnuaire()` — actives,
     * `standard`, visibles : le MÊME filtre que `/agencies`, jamais une copie), VÉRIFIÉES (TCK-3026), qui ont au
     * moins un bien du portefeuille public dans le lieu. Les plus fournies dans le lieu d'abord, départagées par
     * identifiant. Aucun champ de contact.
     *
     * ⚠ La vérification reste un FILTRE, pas seulement l'écusson : une page de lieu est une page d'entrée depuis
     * les moteurs, et elle ne met en avant que des agences vérifiées (le guide « vérifier une agence » dit au
     * visiteur de s'en assurer). En base de dev, aucune agence qui publie à Dakar n'est vérifiée : le bloc y est
     * vide, ce qui est l'état juste. `is_verified` est rendu pour l'écusson du front (TCK-3028, suite).
     */
    private function agencesDu(GeoCity|GeoNeighborhood $lieu): array
    {
        $colonne = $lieu instanceof GeoCity ? 'geo_city_id' : 'geo_neighborhood_id';
        $id = (int) $lieu->getKey();
        $dansLeLieu = fn (Builder $q) => $q->publicPortfolio()
            ->whereHas('address', fn (Builder $a) => $a->where($colonne, $id));

        // `v2` : la forme a changé (TCK-3028, `is_verified`) — une entrée de l'ancienne forme ne se relit pas.
        return Cache::remember("places:agencies:v2:{$colonne}:{$id}", CompteursDuLieu::TTL, function () use ($dansLeLieu) {
            return PublicAgencyController::agencesDeLAnnuaire()
                ->where('agencies.is_verified', true)
                ->whereHas('properties', $dansLeLieu)
                ->withCount(['properties as listings_in_place' => $dansLeLieu])
                ->with('media')
                ->orderByDesc('listings_in_place')
                ->orderBy('agencies.id')
                ->limit(self::AGENCES_MAX)
                ->get()
                ->map(fn (Agency $a) => [
                    'id' => $a->id,
                    'slug' => $a->slug,
                    'name' => $a->name,
                    'logo_url' => $a->getFirstMediaUrl('logo') ?: null,
                    'is_verified' => (bool) $a->is_verified,
                    'listings_count' => (int) $a->listings_in_place,
                ])
                ->values()
                ->all();
        });
    }
}
