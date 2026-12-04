<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Admin\GeoMergeRequest;
use App\Http\Requests\Admin\GeoRenameRequest;
use App\Models\GeoNeighborhood;
use App\Models\Property;
use App\Services\Geo\EtatEditorialDesQuartiers;
use App\Services\Geo\GeoNeighborhoodModeration;
use App\Services\Geo\QuartiersProches;
use App\Services\Places\SlugPublicDeLieu;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Spatie\QueryBuilder\AllowedFilter;

/**
 * TCK-633 (AC5) — la file des quartiers proposés. Les routes sont sous `admin/` et le middleware
 * `super-admin` (cf. `PlatformRoutesDefaultDenyTest`) : aucun geste plateforme ne les ouvre à un
 * opérateur `viewer` ou `support`.
 */
class GeoNeighborhoodAdminController extends Controller
{
    public function __construct(private readonly GeoNeighborhoodModeration $moderation) {}

    public function index(Request $request): JsonResponse
    {
        $base = GeoNeighborhood::query()
            ->whereNull('merged_into_id')
            ->with(['city.region', 'createdBy', 'media'])
            ->withCount('addresses');

        // TCK-3056 — « sans photo », « sans texte » : la définition du résumé, pas une seconde.
        $paginator = GeoNeighborhood::buildQuery($base, $request, [
            AllowedFilter::callback('photo', fn (Builder $q, mixed $v) => $v === 'none' ? EtatEditorialDesQuartiers::sansPhoto($q) : null),
            AllowedFilter::callback('text', fn (Builder $q, mixed $v) => $v === 'none' ? EtatEditorialDesQuartiers::sansTexte($q) : null),
        ])->defaultSort('-created_at')->paginate();
        $lignes = $paginator->getCollection();
        $proches = QuartiersProches::pour($lignes);
        $textes = EtatEditorialDesQuartiers::textes($lignes->map(fn (GeoNeighborhood $q) => (int) $q->id)->values()->all());

        $ville = $request->input('filter.geo_city_id');

        return $this->paginated($paginator, $lignes->map(fn (GeoNeighborhood $q) => $this->ligne($q) + [
            'similar' => $proches[$q->id] ?? [],
            // TCK-3056 — ce qui manque à sa page publique.
            'photo' => EtatEditorialDesQuartiers::photo($q),
            'text' => $textes[$q->id],
        ])->values(), [
            // TCK-3056 — la ville entière, jamais la page : « 48 quartiers à Dakar · 19 sans texte ».
            'summary' => EtatEditorialDesQuartiers::resume(is_numeric($ville) ? (int) $ville : null),
        ]);
    }

    /**
     * TCK-3056 — la fiche d'un quartier : identité, usage, photo, état des textes, dernières annonces et
     * chemin de sa page publique.
     */
    public function show(GeoNeighborhood $neighborhood, SlugPublicDeLieu $slugs): JsonResponse
    {
        $q = $neighborhood;
        $photo = $q->getFirstMedia('cover');
        $biens = fn () => Property::query()->whereHas('address', fn (Builder $a) => $a->where('geo_neighborhood_id', $q->id));

        $derniers = $biens()
            ->with('agency:id,name')
            ->latest('created_at')
            ->orderByDesc('id')
            ->limit(5)
            ->get(['id', 'title', 'reference_number', 'agency_id', 'created_at']);

        return $this->json(['data' => $this->ligne($q) + [
            'properties_count' => $biens()->count(),
            'photo' => [
                'state' => EtatEditorialDesQuartiers::photo($q),
                'url' => $photo?->getUrl('display'),
                'added_at' => $this->instant($photo?->created_at),
            ],
            'text' => EtatEditorialDesQuartiers::textes([(int) $q->id])[$q->id],
            'latest_properties' => $derniers->map(fn (Property $p) => [
                'id' => $p->id,
                'title' => $p->title,
                'reference' => $p->reference_number,
                'agency' => $p->agency !== null ? ['id' => $p->agency->id, 'name' => $p->agency->name] : null,
                'created_at' => $this->instant($p->created_at),
            ])->values(),
            'public_path' => '/places/'.$slugs->deLaVille($q->city).'/'.$slugs->duQuartier($q),
        ]]);
    }

    public function approve(Request $request, GeoNeighborhood $neighborhood): JsonResponse
    {
        return $this->json(['data' => $this->ligne($this->moderation->approuver($neighborhood, $request->user()))]);
    }

    public function reject(Request $request, GeoNeighborhood $neighborhood): JsonResponse
    {
        return $this->json(['data' => $this->ligne($this->moderation->rejeter($neighborhood, $request->user()))]);
    }

    public function rename(GeoRenameRequest $request, GeoNeighborhood $neighborhood): JsonResponse
    {
        return $this->json(['data' => $this->ligne($this->moderation->renommer($neighborhood, (string) $request->validated('name'), $request->user()))]);
    }

    public function merge(GeoMergeRequest $request, GeoNeighborhood $neighborhood): JsonResponse
    {
        $cible = GeoNeighborhood::query()->findOrFail((int) $request->validated('into_id'));

        return $this->json(['data' => $this->ligne($this->moderation->fusionner($neighborhood, $cible, $request->user()))]);
    }

    /**
     * Une ligne de la console. Publique pour `GeoNeighborhoodCoverController` (TCK-2844), dont les
     * écritures rendent la ligne sous cette même forme.
     *
     * @return array<string, mixed>
     */
    public function ligne(GeoNeighborhood $q): array
    {
        $q->loadMissing(['city.region', 'createdBy', 'media']);
        $photo = $q->getFirstMedia('cover');

        return [
            'id' => $q->id,
            'name' => $q->name,
            'slug' => $q->slug,
            'status' => $q->status->value,
            'origin' => $q->origin->value,
            'city' => ['id' => $q->city->id, 'name' => $q->city->name],
            'region' => ['id' => $q->city->region->id, 'name' => $q->city->region->name],
            // P235.02 (TCK-2369) — le nom sans coordonnée, « — » pour un compte sans nom.
            'created_by' => $q->createdBy !== null ? ['id' => $q->createdBy->id, 'name' => $q->createdBy->nameWithoutContact()] : null,
            'addresses_count' => (int) ($q->addresses_count ?? $q->addresses()->count()),
            'created_at' => $this->instant($q->created_at),
            // TCK-2844 (ADR-0109) — la photo de la tuile et sa seule provenance utile à la console.
            'cover' => $photo !== null ? ['url' => $photo->getUrl('display'), 'source' => (string) $photo->getCustomProperty('source', 'upload')] : null,
        ];
    }
}
