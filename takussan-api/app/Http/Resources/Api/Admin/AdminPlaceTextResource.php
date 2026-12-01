<?php

namespace App\Http\Resources\Api\Admin;

use App\Http\Resources\Bases\BaseResource;
use App\Models\PlaceText;
use Illuminate\Http\Request;

/**
 * TCK-3027 (ADR-0141 § 5) — le texte d'un lieu tel que la console super-admin le lit : brouillon OU publié,
 * avec son état et sa signature. Le site public ne lit jamais cette forme (`PlaceTextResource`, publié seul).
 *
 * @property PlaceText $resource
 */
class AdminPlaceTextResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        $texte = $this->resource;
        $relecteur = $texte->reviewedBy;

        return [
            'locale' => $texte->locale,
            'intro' => $texte->intro,
            'body' => $texte->body,
            'author_name' => $texte->author_name,
            'status' => $texte->published_at !== null ? 'published' : 'draft',
            'reviewed_by' => $relecteur !== null ? ['id' => $relecteur->id, 'name' => $relecteur->full_name] : null,
            'reviewed_at' => $this->iso($texte->reviewed_at),
            'published_at' => $this->iso($texte->published_at),
            'updated_at' => $this->iso($texte->updated_at),
        ];
    }
}
