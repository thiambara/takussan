<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Admin\ListAdminTagsRequest;
use App\Models\Enums\TagType;
use App\Models\Property;
use App\Models\Tag;
use App\Services\Tags\TagCatalog;
use App\Services\Tags\TagModeration;
use App\Support\CaseInsensitive;
use Illuminate\Http\JsonResponse;

/**
 * TCK-3056 (audit 11 § 4) — la liste des équipements et des étiquettes CRM de la console, sous
 * `super-admin`. Avant elle, la console lisait `/api/tags`, la liste de TOUT compte connecté, qui ne dit
 * ni si une étiquette se fusionne ni si elle se supprime.
 *
 * `mergeable` et `deletable` sont rendus par LES règles de la fusion et de la suppression
 * (`TagModeration::refusDeFusion()`, `TagModeration::supprimable()`), jamais par une copie.
 *
 * Les genres : `amenity` = les équipements (`amenity`, et `feature`, son ancien nom, que
 * `tags:sync-catalog` convertit) ; `label` = les étiquettes CRM des agences (`crm`, et `label`, type
 * encore admis à la création). Chaque type tombe dans un genre, et un seul.
 */
class TagCatalogAdminController extends Controller
{
    /** @var array<string, list<string>> */
    private const TYPES_PAR_GENRE = [
        'amenity' => [TagType::Amenity->value, TagType::Feature->value],
        'label' => [TagType::Crm->value, TagType::Label->value],
    ];

    public function index(ListAdminTagsRequest $request): JsonResponse
    {
        $genre = $request->validated('filter.kind');
        $statut = $request->validated('filter.status');
        $recherche = trim((string) $request->validated('filter.search'));

        $paginator = Tag::query()
            ->select('tags.*')
            // Le fait que lit la règle de fusion, en une requête pour la page.
            ->selectRaw('exists(select 1 from taggables t where t.tag_id = tags.id and t.taggable_type <> ?) as porte_autre_chose', [Property::class])
            ->withCount(['properties', 'customers'])
            ->when($genre !== null, fn ($q) => $q->whereIn('tags.type', self::TYPES_PAR_GENRE[$genre]))
            ->when($statut !== null, fn ($q) => $q->where('tags.status', $statut))
            ->when($recherche !== '', fn ($q) => $q->whereRaw(
                CaseInsensitive::sql('tags.name')." like ? escape '\\'",
                ['%'.addcslashes(CaseInsensitive::fold($recherche), '%_\\').'%'],
            ))
            ->orderByRaw('tags.name COLLATE "und-x-icu"')
            ->orderBy('tags.id')
            ->paginate($request->taillePage(), ['*'], 'page', $request->numeroPage());

        return $this->paginated($paginator, $paginator->getCollection()->map(fn (Tag $t) => $this->ligne($t))->values());
    }

    /** @return array<string, mixed> */
    private function ligne(Tag $t): array
    {
        $estUneEtiquette = in_array($t->type?->value, self::TYPES_PAR_GENRE['label'], true);

        return [
            'id' => $t->id,
            'name' => $t->name,
            'slug' => $t->slug,
            'type' => $t->type?->value,
            'icon' => $t->icon,
            'color' => $t->color,
            'status' => $t->status?->value,
            'properties_count' => (int) $t->properties_count,
            'clients_count' => $estUneEtiquette ? (int) $t->customers_count : null,
            // Le catalogue versionné : celui des équipements, ou celui des étiquettes CRM.
            'in_catalog' => $estUneEtiquette
                ? in_array(CaseInsensitive::fold($t->name), array_map(CaseInsensitive::fold(...), TagCatalog::CRM), true)
                : TagCatalog::estUnEquipement($t->name),
            'mergeable' => TagModeration::refusDeFusion($t, (bool) $t->porte_autre_chose) === null,
            'deletable' => TagModeration::supprimable((int) $t->properties_count, (int) $t->customers_count),
        ];
    }
}
