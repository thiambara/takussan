<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\AddRadarListingSourceRequest;
use App\Http\Requests\Api\Admin\StoreRadarListingRequest;
use App\Http\Resources\Api\Admin\RadarListingResource;
use App\Models\Enums\RadarSourceSite;
use App\Models\RadarListing;
use App\Services\Radar\RadarListingIntake;
use App\Support\Http\ParametreUnique;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-2386 (ADR-0077 §2) — la saisie et la liste du Radar. Toutes les routes sont gardées par
 * `super-admin` + `platform-can:platform.radar.operate` (`routes/api/admin-radar.php`).
 */
class RadarListingController extends Controller
{
    /**
     * 201 `{data: [{id, stage, existing, requeued}]}` — une ligne par URL, une seule pour un texte ou
     * des captures. `requeued` : une fiche connue dont l'extraction avait échoué, remise en file.
     */
    public function store(StoreRadarListingRequest $request, RadarListingIntake $intake): JsonResponse
    {
        $user = $request->user();
        $site = RadarSourceSite::tryFrom((string) $request->validated('source_site'));

        $results = match (true) {
            $request->validated('urls') !== null => $intake->fromUrls(array_values($request->validated('urls')), $user),
            $request->validated('captures') !== null => [$intake->fromCaptures(array_values($request->file('captures')), $site, $user)],
            default => [$intake->fromText((string) $request->validated('text'), $site, $user)],
        };

        return $this->json(['data' => array_map(fn (array $result): array => [
            'id' => $result['listing']->id,
            'stage' => $result['listing']->stage->value,
            'existing' => $result['existing'],
            'requeued' => $result['requeued'],
        ], $results)], 201);
    }

    public function index(Request $request): JsonResponse
    {
        // TCK-3064 — la file des sources disparues se lit de la plus récente disparition à la plus ancienne.
        $gone = filter_var(ParametreUnique::valeur($request->input('filter.source_gone')), FILTER_VALIDATE_BOOLEAN);
        $paginator = RadarListing::buildQuery(null, $request)
            ->defaultSort($gone ? '-source_gone_at' : '-created_at')
            ->paginate()
            ->withQueryString();
        RadarListingResource::preparePage($paginator->getCollection(), $request);

        return $this->paginated($paginator, RadarListingResource::collection($paginator)->toArray($request));
    }

    public function show(RadarListing $listing): JsonResponse
    {
        // TCK-3066 — `closed` : qui a clos la fiche, et quand (le bandeau d'une fiche close).
        return $this->json(['data' => (new RadarListingResource($listing->load(['advertiser', 'media'])))->withNeighborhoodLink()->withProvenances()->withClosure()]);
    }

    /**
     * TCK-3066 — `POST listings/{listing}/source` : un texte ou des captures ajoutés à une annonce `extraction_failed`,
     * l'extraction relancée sur la même fiche. 409 `radar.listing.not_failed` à toute autre étape.
     */
    public function source(AddRadarListingSourceRequest $request, RadarListing $listing, RadarListingIntake $intake): JsonResponse
    {
        $updated = $intake->addSource($listing, $request->text(), $request->captures(), $request->user());

        return $this->json(['data' => (new RadarListingResource($updated->load(['advertiser', 'media'])))->withNeighborhoodLink()->withProvenances()->withClosure()]);
    }
}
