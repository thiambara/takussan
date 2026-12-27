<?php

namespace App\Services\Referentials;

use App\Models\Agency;
use App\Models\Enums\ReferentialStatus;
use App\Models\Enums\TagType;
use App\Models\GeoNeighborhood;
use App\Models\Property;
use App\Models\Tag;
use App\Services\Geo\GeoNeighborhoodResolver;
use App\Services\Geo\QuartiersProches;
use Illuminate\Database\Query\Builder;
use Illuminate\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3056 (ADR-0142, audit 11 § 3) — la file UNIQUE des propositions des Référentiels : les équipements
 * saisis hors du catalogue et les quartiers saisis hors du référentiel, EN ATTENTE, dans un seul ordre
 * (la plus ancienne d'abord) et une seule pagination — une requête d'union, pas deux pages juxtaposées.
 *
 * Les décisions restent sur leurs routes (`admin/tags/{tag}/…`, `admin/geo/neighborhoods/{n}/…`).
 *
 * {@see self::compter()} est LE compte des propositions : la pastille « Référentiels » et la file
 * `proposals` de l'accueil de la console (TCK-3038) le lisent, jamais un second calcul.
 */
final class ReferentialProposals
{
    public const KINDS = ['amenity', 'neighborhood'];

    /** Le nombre d'annonces sources rendues par ligne. */
    public const SOURCES_MAX = 3;

    /** @return array{amenity: int, neighborhood: int, total: int} */
    public function compter(): array
    {
        $amenity = $this->equipements()->count();
        $neighborhood = $this->quartiers()->count();

        return ['amenity' => $amenity, 'neighborhood' => $neighborhood, 'total' => $amenity + $neighborhood];
    }

    /** TCK-3038 — la proposition en attente la plus ancienne (le « plus ancien » de la file `proposals`). */
    public function plusAncienne(): ?string
    {
        $dates = array_filter([$this->equipements()->min('tags.created_at'), $this->quartiers()->min('geo_neighborhoods.created_at')]);

        return $dates === [] ? null : (string) min($dates);
    }

    /**
     * Les propositions en attente, la plus ancienne d'abord ; ou les REFUSÉES, la plus récemment touchée d'abord (TCK-3676).
     *
     * @param  list<string>  $kinds
     * @return LengthAwarePaginator<int, array<string, mixed>>
     */
    public function page(array $kinds, int $parPage, int $page, ReferentialStatus $statut = ReferentialStatus::Pending): LengthAwarePaginator
    {
        $refusees = $statut === ReferentialStatus::Rejected;
        $parts = [];
        if (in_array('amenity', $kinds, true)) {
            $parts[] = $this->equipements($statut)->selectRaw("'amenity' as kind, tags.id, tags.created_at, tags.updated_at");
        }
        if (in_array('neighborhood', $kinds, true)) {
            $parts[] = $this->quartiers($statut)->selectRaw("'neighborhood' as kind, geo_neighborhoods.id, geo_neighborhoods.created_at, geo_neighborhoods.updated_at");
        }
        $union = array_shift($parts);
        foreach ($parts as $part) {
            $union->unionAll($part);
        }

        $paginator = DB::query()->fromSub($union, 'propositions')
            ->when($refusees, fn (Builder $q) => $q->orderByRaw('updated_at desc nulls last'))
            ->orderBy('created_at')->orderBy('kind')->orderBy('id')
            ->paginate($parPage, ['kind', 'id', 'created_at'], 'page', $page);

        $cles = collect($paginator->items());
        $tags = $this->hydraterEquipements($cles->where('kind', 'amenity')->pluck('id')->map(fn ($id) => (int) $id)->all());
        $quartiers = $this->hydraterQuartiers($cles->where('kind', 'neighborhood')->pluck('id')->map(fn ($id) => (int) $id)->all());

        $paginator->setCollection($cles->map(fn (object $c) => $c->kind === 'amenity'
            ? $tags[(int) $c->id]
            : $quartiers[(int) $c->id])->values());

        return $paginator;
    }

    private function equipements(ReferentialStatus $statut = ReferentialStatus::Pending): Builder
    {
        return DB::table('tags')
            ->where('tags.type', TagType::Amenity->value)
            ->where('tags.status', $statut->value);
    }

    private function quartiers(ReferentialStatus $statut = ReferentialStatus::Pending): Builder
    {
        return DB::table('geo_neighborhoods')
            ->where('geo_neighborhoods.status', $statut->value)
            ->whereNull('geo_neighborhoods.merged_into_id');
    }

    /**
     * @param  list<int>  $ids
     * @return array<int, array<string, mixed>>
     */
    private function hydraterEquipements(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        $tags = Tag::query()->whereKey($ids)->with('createdBy')->withCount('properties')->get();

        // « Proche de : … » — les équipements APPROUVÉS dont le nom, replié sans accents ni ponctuation,
        // coïncide : la même clé que pour les quartiers (TCK-788).
        $approuves = Tag::query()
            ->where('type', TagType::Amenity->value)
            ->where('status', ReferentialStatus::Approved->value)
            ->orderByRaw('name COLLATE "und-x-icu"')
            ->get(['id', 'name'])
            ->groupBy(fn (Tag $t) => GeoNeighborhoodResolver::cleSansAccents($t->name));

        // Les annonces qui l'ont saisie : d'abord celles où son AUTEUR l'a rattachée, puis les plus anciennes.
        $sources = $this->sources(
            DB::table('taggables')
                ->join('tags', 'tags.id', '=', 'taggables.tag_id')
                ->join('properties', 'properties.id', '=', 'taggables.taggable_id')
                ->where('taggables.taggable_type', Property::class)
                ->whereIn('taggables.tag_id', $ids)
                ->whereNull('properties.deleted_at')
                ->selectRaw('taggables.tag_id as cle, properties.id, properties.title, properties.reference_number, properties.agency_id')
                ->selectRaw('row_number() over (partition by taggables.tag_id order by (taggables.attached_by_id is not distinct from tags.created_by_id) desc, taggables.created_at asc nulls last, properties.id asc) as rang'),
        );

        $lignes = [];
        foreach ($tags as $t) {
            $lignes[$t->id] = [
                'kind' => 'amenity',
                'id' => $t->id,
                'name' => $t->name,
                'city' => null,
                'proposed_by' => $t->createdBy !== null ? ['id' => $t->createdBy->id, 'name' => $t->createdBy->nameWithoutContact()] : null,
                'proposed_at' => $t->created_at,
                'properties_count' => (int) $t->properties_count,
                'similar' => ($approuves[GeoNeighborhoodResolver::cleSansAccents($t->name)] ?? collect())
                    ->map(fn (Tag $a) => ['id' => (int) $a->id, 'name' => $a->name])->values()->all(),
                'sources' => $sources[$t->id] ?? [],
                'location' => null,
            ];
        }

        return $lignes;
    }

    /**
     * @param  list<int>  $ids
     * @return array<int, array<string, mixed>>
     */
    private function hydraterQuartiers(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        $quartiers = GeoNeighborhood::query()->whereKey($ids)->with(['city', 'createdBy'])->get();
        $proches = QuartiersProches::pour($quartiers);

        $adresses = fn () => DB::table('addresses')
            ->join('properties', 'properties.id', '=', 'addresses.addressable_id')
            ->where('addresses.addressable_type', Property::class)
            ->whereIn('addresses.geo_neighborhood_id', $ids)
            ->whereNull('properties.deleted_at');

        $comptes = $adresses()
            ->groupBy('addresses.geo_neighborhood_id')
            ->selectRaw('addresses.geo_neighborhood_id as cle, count(distinct properties.id) as n')
            ->pluck('n', 'cle');

        // La première annonce saisie dans le quartier est celle qui l'a proposé.
        $sources = $this->sources($adresses()
            ->selectRaw('addresses.geo_neighborhood_id as cle, properties.id, properties.title, properties.reference_number, properties.agency_id')
            ->selectRaw('row_number() over (partition by addresses.geo_neighborhood_id order by properties.created_at asc, properties.id asc) as rang'));

        // Pour la carte : la position d'une annonce du quartier, la plus ancienne qui en porte une.
        $positions = $adresses()
            ->whereNotNull('addresses.latitude')->whereNotNull('addresses.longitude')
            ->selectRaw('distinct on (addresses.geo_neighborhood_id) addresses.geo_neighborhood_id as cle, addresses.latitude, addresses.longitude')
            ->orderBy('addresses.geo_neighborhood_id')->orderBy('properties.created_at')->orderBy('properties.id')
            ->get()
            ->keyBy('cle');

        $lignes = [];
        foreach ($quartiers as $q) {
            $position = $positions[$q->id] ?? null;
            $lignes[$q->id] = [
                'kind' => 'neighborhood',
                'id' => $q->id,
                'name' => $q->name,
                'city' => ['id' => $q->city->id, 'name' => $q->city->name],
                'proposed_by' => $q->createdBy !== null ? ['id' => $q->createdBy->id, 'name' => $q->createdBy->nameWithoutContact()] : null,
                'proposed_at' => $q->created_at,
                'properties_count' => (int) ($comptes[$q->id] ?? 0),
                'similar' => $proches[$q->id] ?? [],
                'sources' => $sources[$q->id] ?? [],
                'location' => match (true) {
                    $position !== null => ['lat' => (float) $position->latitude, 'lng' => (float) $position->longitude],
                    $q->latitude !== null && $q->longitude !== null => ['lat' => (float) $q->latitude, 'lng' => (float) $q->longitude],
                    default => null,
                },
            ];
        }

        return $lignes;
    }

    /**
     * Les {@see self::SOURCES_MAX} premières annonces par proposition, d'une requête classée par `rang`.
     *
     * @return array<int, list<array{property_id: int, title: string|null, reference: string|null, agency: array{id: int, name: string}|null}>>
     */
    private function sources(Builder $classees): array
    {
        $lignes = DB::query()->fromSub($classees, 'classees')
            ->where('rang', '<=', self::SOURCES_MAX)
            ->orderBy('cle')->orderBy('rang')
            ->get();

        $agences = Agency::query()
            ->whereKey($lignes->pluck('agency_id')->filter()->unique()->values())
            ->pluck('name', 'id');

        $parCle = [];
        foreach ($lignes as $l) {
            $parCle[(int) $l->cle][] = [
                'property_id' => (int) $l->id,
                'title' => $l->title,
                'reference' => $l->reference_number,
                'agency' => $l->agency_id !== null && isset($agences[$l->agency_id])
                    ? ['id' => (int) $l->agency_id, 'name' => $agences[$l->agency_id]]
                    : null,
            ];
        }

        return $parCle;
    }
}
