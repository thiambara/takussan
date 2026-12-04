<?php

namespace App\Http\Resources\Api\Admin;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Address;
use App\Models\Agency;
use App\Models\Property;
use App\Services\Admin\PropertyCatalog;
use App\Services\Media\PublicPhotoUrl;
use Illuminate\Http\Request;

/**
 * TCK-3053 — une ligne du catalogue des biens de la console : les colonnes demandées (`fields[properties]`), la
 * ville, l'agence, et la CONFIANCE du bien ({@see PropertyCatalog::trustOf()}), toujours rendue — elle se lit dans la
 * requête de la page, jamais une requête par ligne.
 *
 * @mixin Property
 */
class PropertyCatalogResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        $address = $this->resource->relationLoaded('address') ? $this->resource->address : null;
        $agency = $this->resource->relationLoaded('agency') ? $this->resource->agency : null;

        return [
            'id' => $this->id,
            'reference_number' => $this->whenHas('reference_number'),
            'title' => $this->whenHas('title'),
            'slug' => $this->whenHas('slug'),
            'type' => $this->whenHas('type', fn ($valeur) => $valeur?->value),
            'contract_type' => $this->whenHas('contract_type', fn ($valeur) => $valeur?->value),
            'rent_period' => $this->whenHas('rent_period', fn ($valeur) => $valeur?->value),
            'status' => $this->whenHas('status', fn ($valeur) => $valeur?->value),
            'visibility' => $this->whenHas('visibility', fn ($valeur) => $valeur?->value),
            'price' => $this->whenHas('price', fn ($valeur) => (float) $valeur),
            'currency' => $this->whenHas('currency', fn ($valeur) => $valeur?->value),
            'published_at' => $this->whenHas('published_at', fn ($valeur) => $this->iso($valeur)),
            'updated_at' => $this->whenHas('updated_at', fn ($valeur) => $this->iso($valeur)),
            'created_at' => $this->whenHas('created_at', fn ($valeur) => $this->iso($valeur)),
            'location' => ['city' => $address instanceof Address ? $address->city : null],
            'agency' => $agency instanceof Agency ? ['id' => $agency->id, 'name' => $agency->name] : null,
            'trust' => PropertyCatalog::trustOf($this->resource),
            // TCK-3053 — la vignette de la carte du téléphone, sur `include=mainPhoto` seulement (le contrôleur charge
            // alors les photos de la page) : conversion publique `thumbnail`, jamais l'original, filigrane respecté.
            'main_photo_url' => $this->when($this->resource->relationLoaded('media'), fn () => ($media = $this->resource->getFirstMedia('photos')) !== null
                ? PublicPhotoUrl::upTo($media, 'thumbnail', fn () => $this->resource->requiresWatermark())
                : null),
        ];
    }
}
