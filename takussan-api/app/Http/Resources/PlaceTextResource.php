<?php

namespace App\Http\Resources;

use App\Http\Resources\Bases\BaseResource;
use App\Models\PlaceText;
use Illuminate\Http\Request;

/**
 * TCK-3026 (ADR-0141 § 5) — le texte PUBLIÉ d'un lieu, tel que le site public le sert.
 *
 * Ni `reviewed_by_id` ni aucun champ du compte du relecteur hormis son nom : `author_name` est la
 * signature, `reviewed_by` le nom affiché du relecteur (`reviewedBy` du JSON-LD). `updated_at` est
 * le `dateModified` du JSON-LD. `signed_by_editorial_team` dit que la signature est celle de la rédaction, donc une
 * organisation et non une personne (TCK-3132).
 *
 * @property PlaceText $resource
 */
class PlaceTextResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        $relecteur = $this->resource->reviewedBy;

        return [
            'locale' => $this->resource->locale,
            'intro' => $this->resource->intro,
            'body' => $this->resource->body,
            'author_name' => $this->resource->author_name,
            'signed_by_editorial_team' => $this->resource->signeParLaRedaction(),
            'reviewed_by' => $relecteur !== null && $relecteur->full_name !== '' ? $relecteur->full_name : null,
            'reviewed_at' => $this->iso($this->resource->reviewed_at),
            'published_at' => $this->iso($this->resource->published_at),
            'updated_at' => $this->iso($this->resource->updated_at),
        ];
    }
}
