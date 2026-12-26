<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\SyncPropertyTagRequest;
use App\Http\Resources\PropertyTagResource;
use App\Models\Enums\TagType;
use App\Models\Property;
use App\Models\Tag;
use App\Services\Property\PropertyRewriteModeration;
use App\Services\Tags\TagProposals;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class PropertyTagController extends Controller
{
    /**
     * TCK-488 — la synchronisation porte sur les ÉQUIPEMENTS, pas sur tous les tags du bien.
     *
     * `sync()` nu remplaçait la totalité de la table de liaison. Or `SyncPropertyTagRequest`
     * n'accepte que des ids de type `amenity` : un tag d'un autre type ne pouvait ni être renvoyé
     * par l'appelant (422) ni survivre à l'appel (détaché). L'écran d'édition n'affiche que les
     * équipements — *il ne peut pas répondre de ce qu'il ne montre pas*, et le seeder de couverture
     * attache couramment des tags `feature` aux biens.
     *
     * Le périmètre de l'écriture est donc celui de la validation : ce qui est hors de sa portée
     * est reconduit tel quel.
     *
     * P330.05 (ADR-0153) — deux formes : `tag_ids` remplace la liste des équipements ; `add_tag_ids` et `remove_tag_ids`
     * disent le geste, et ce qu'un collègue a changé entre-temps reste. Ajouter un équipement déjà là, en retirer un
     * déjà parti ou un tag d'un autre type : sans effet.
     */
    public function sync(SyncPropertyTagRequest $request, Property $property, TagProposals $propositions): JsonResponse
    {
        $data = $request->validated();

        $changements = DB::transaction(function () use ($data, $request, $property, $propositions): array {
            // P330.05 — le bien verrouillé : deux gestes partis de la même lecture s'écrivent l'un après l'autre.
            Property::query()->whereKey($property->getKey())->lockForUpdate()->value('id');
            $portes = $property->tags()->pluck('tags.type', 'tags.id')
                ->map(fn (mixed $type): string => $type instanceof TagType ? $type->value : (string) $type);

            // TCK-633 (ADR-0062 §5, D9) — les équipements tapés deviennent des propositions.
            $proposes = $propositions->resoudre($data['tag_names'] ?? [], $request->user());

            // Hors de la forme neuve, la liste rendue REMPLACE les équipements du bien.
            $gardes = $request->parGestes()
                ? $portes->reject(fn (string $type, int $id): bool => $type === TagType::Amenity->value && in_array($id, array_map('intval', $data['remove_tag_ids'] ?? []), true))
                : $portes->reject(fn (string $type): bool => $type === TagType::Amenity->value);
            $poses = $request->parGestes() ? ($data['add_tag_ids'] ?? []) : $data['tag_ids'];

            $changements = $property->tags()->sync(array_values(array_unique([...$gardes->keys()->all(), ...array_map('intval', $poses), ...$proposes])));

            // TCK-633 (D9) — qui rattache : une proposition en attente ne sort sur une fiche publique
            // que là où son AUTEUR l'a rattachée (`Tag::scopeVisiblesSurUneFiche`). Seules les liaisons
            // NOUVELLES sont marquées : un aller-retour du formulaire ne réattribue rien.
            if ($changements['attached'] !== []) {
                DB::table('taggables')
                    ->where('taggable_type', $property->getMorphClass())
                    ->where('taggable_id', $property->getKey())
                    ->whereIn('tag_id', $changements['attached'])
                    ->update(['attached_by_id' => $request->user()->getKey()]);
            }

            return $changements;
        });

        // TCK-633 (lot E) — le filtre Équipements lit l'index, et cette route ne touche pas la ligne
        // `properties` : sans réindexation, le bien restait introuvable par ses équipements.
        // TCK-1099 (P90.01) — `reindexer()`, pas `searchable()` : un brouillon ou un bien d'agence
        // non active n'a rien à faire dans l'index.
        if (array_filter($changements) !== []) {
            $property->reindexer();
            // TCK-611 (ADR-0043, amendement du 2026-11-16) — les équipements sont affichés : en changer la
            // liste est une réécriture, qui repasse par la file de l'agence.
            app(PropertyRewriteModeration::class)->afterOffColumnRewrite($property);
        }

        // TCK-2045 (P61.04) — par la ressource : le modèle brut rendait son `pivot`, nom de classe compris.
        return $this->json([
            'data' => PropertyTagResource::collection($property->tags()->get())->resolve($request),
            // TCK-3361 (P279.07) — la réécriture a pu retirer le bien du site : l'écran le lit ici, il ne le devine pas.
            'property' => ['status' => $property->status?->value],
        ]);
    }

    public function destroy(Request $request, Property $property, Tag $tag): JsonResponse
    {
        $this->authorize('update', $property);

        if ($property->tags()->detach($tag->id) > 0) {
            $property->reindexer();
            // TCK-611 (ADR-0043, amendement du 2026-11-16) — les équipements sont affichés : en changer la
            // liste est une réécriture, qui repasse par la file de l'agence.
            app(PropertyRewriteModeration::class)->afterOffColumnRewrite($property);
        }

        return $this->json(null, 204);
    }
}
