<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\BulkArchivePropertyCatalogRequest;
use App\Http\Requests\Api\Admin\IndexPropertyCatalogRequest;
use App\Http\Resources\Api\Admin\PropertyCatalogResource;
use App\Http\Resources\Api\Admin\PropertySheetResource;
use App\Models\Property;
use App\Services\Admin\PropertyCatalog;
use App\Services\Property\PropertyBulkArchiveService;
use App\Support\Http\ParametreUnique;
use Illuminate\Http\JsonResponse;

/**
 * TCK-3053 (audit 11 § 2, chantier B) — le catalogue des biens de la console, lu par l'espace de la console et non
 * plus par `/api/properties` (la route d'agence, qui rendait 200 et `total = 0` à un `viewer` : « Aucun bien »).
 * Sous le préfixe `admin` sans geste déclaré : `super_admin` seul ; tout autre niveau reçoit 403.
 */
class PropertyCatalogController extends Controller
{
    /** `GET /api/admin/properties` — filtres de la page, `filter[trust]`, tri `-updated_at` par défaut. */
    public function index(IndexPropertyCatalogRequest $request): JsonResponse
    {
        $trust = $request->validated('filter.trust');

        // `trust` n'est pas un filtre du modèle (il servirait aussi `/api/properties`) : il s'applique à la base, et
        // sort de la requête avant que spatie ne refuse un filtre inconnu.
        // Les deux sacs : `BaseFormRequest` recopie l'entrée normalisée dans la source d'entrée (le corps JSON d'un GET
        // envoyé en `application/json`), que `input()`, lu par spatie, fait passer avant la requête.
        foreach (array_filter([$request->query, $request->isJson() ? $request->json() : null]) as $bag) {
            $filters = $bag->all('filter');
            if (array_key_exists('trust', $filters)) {
                unset($filters['trust']);
                $bag->set('filter', $filters);
            }
        }

        $base = Property::query();
        PropertyCatalog::applyTrustFilter($base, is_string($trust) ? $trust : null);

        $query = Property::buildQuery($base, $request)
            ->defaultSorts(...Property::defaultSortsWithRelevance('-updated_at', '-id'))
            ->with(['address', 'agency']);
        PropertyCatalog::selectTrust($query->getEloquentBuilder());
        // TCK-3053 — `include=mainPhoto` : les photos de toute la page en une requête (la ressource lit `getFirstMedia`
        // sur la relation chargée), jamais une par bien.
        if (in_array('mainPhoto', $this->requestedIncludes($request), true)) {
            $query->with(['media' => fn ($media) => $media->where('collection_name', 'photos')]);
        }

        $properties = $query->paginate($this->tailleDePage($request));

        return $this->paginated($properties, PropertyCatalogResource::collection($properties)->resolve($request));
    }

    /** @return list<string> */
    private function requestedIncludes(IndexPropertyCatalogRequest $request): array
    {
        $raw = ParametreUnique::chaine($request, 'include');

        return $raw === null ? [] : array_map('trim', explode(',', $raw));
    }

    /** `GET /api/admin/properties/{property}` — la fiche latérale. */
    public function show(Property $property): JsonResponse
    {
        $property->load(['address', 'agency', 'media', 'platformHoldBy']);

        return $this->json(['data' => (new PropertySheetResource($property))->resolve()]);
    }

    /**
     * `POST /api/admin/properties/bulk-archive` — un résultat par bien (`{id, ok, code}`), un journal par bien archivé
     * (`property.archived_bulk`, motif compris) : un refus n'annule pas les autres.
     */
    public function bulkArchive(BulkArchivePropertyCatalogRequest $request, PropertyBulkArchiveService $service): JsonResponse
    {
        $ids = array_map('intval', $request->validated('ids'));
        $outcome = $service->archive($ids, $request->user(), $request->validated('reason'));
        $failed = collect($outcome['failed'])->keyBy('id');

        $results = array_map(fn (int $id): array => $failed->has($id)
            ? ['id' => $id, 'ok' => false, 'code' => 'property.'.$failed[$id]['reason']]
            : ['id' => $id, 'ok' => true, 'code' => null], array_values(array_unique($ids)));

        return $this->json(['data' => $results, 'meta' => ['archived' => $outcome['archived']]]);
    }
}
