<?php

namespace App\Http\Resources\Api\Admin;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Address;
use App\Models\Agency;
use App\Models\Property;
use App\Services\Admin\PropertyCatalog;
use App\Services\Media\PublicPhotoUrl;
use Illuminate\Http\Request;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/**
 * TCK-3053 — la fiche latérale d'un bien du catalogue : photos (8 au plus, conversions publiques filigranées
 * seulement), prix, type, agence, ville, publication, confiance, verrou posé (quand, par qui, motif), les dix derniers
 * événements, la clé du dossier de modération s'il a une source ouverte, et le slug public s'il est en ligne.
 *
 * @mixin Property
 */
class PropertySheetResource extends BaseResource
{
    public const MAX_PHOTOS = 8;

    public function toArray(Request $request): array
    {
        $address = $this->resource->address;
        $agency = $this->resource->agency;
        $trust = PropertyCatalog::trustOf($this->resource);
        // « En ligne » au sens du site : la règle du catalogue public (`Property::public()`), jamais la seule visibilité.
        $public = $this->resource::query()->public()->whereKey($this->id)->exists();

        return [
            'id' => $this->id,
            'reference_number' => $this->reference_number,
            'title' => $this->title,
            'type' => $this->enumValue($this->type),
            'contract_type' => $this->enumValue($this->contract_type),
            'rent_period' => $this->enumValue($this->rent_period),
            'status' => $this->enumValue($this->status),
            'visibility' => $this->enumValue($this->visibility),
            'price' => (float) $this->price,
            'currency' => $this->enumValue($this->currency),
            'published_at' => $this->iso($this->published_at),
            'updated_at' => $this->iso($this->updated_at),
            'location' => [
                'city' => $address instanceof Address ? $address->city : null,
                'neighborhood' => $address instanceof Address ? $address->neighborhood : null,
            ],
            'agency' => $agency instanceof Agency ? ['id' => $agency->id, 'name' => $agency->name] : null,
            'photos' => $this->resource->getMedia('photos')->take(self::MAX_PHOTOS)->values()
                ->map(fn (Media $media) => PublicPhotoUrl::upTo($media, 'preview', fn () => $this->resource->requiresWatermark()))
                ->filter()->values()->all(),
            'trust' => $trust,
            'hold' => PropertyCatalog::holdOf($this->resource),
            'history' => PropertyCatalog::historyOf($this->resource),
            'moderation_key' => PropertyCatalog::moderationKeyOf($this->resource, $trust),
            'public_slug' => $public ? $this->slug : null,
        ];
    }
}
