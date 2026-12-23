<?php

namespace App\Http\Requests\Public;

use App\Http\Requests\BaseFormRequest;
use App\Services\Market\IndiceDesPrix;
use App\Services\Places\CompteursDuLieu;
use Illuminate\Validation\Rule;

/**
 * TCK-3031 — le contrat de lecture de `GET /api/public/market-index` et de son historique.
 *
 * `place` est le chemin PUBLIC d'un lieu, tel que `/places/{ville}/{quartier}` l'écrit (TCK-3026) :
 * `dakar` ou `dakar/mermoz`. Obligatoire pour l'historique.
 */
class MarketIndexRequest extends BaseFormRequest
{
    /** Endpoint public : rien n'est autorisé avant la validation. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'place' => [
                $this->routeIs('public.market-index.history') ? 'required' : 'nullable',
                'string',
                'regex:#^[a-z0-9-]{1,200}(/[a-z0-9-]{1,200})?$#',
            ],
            'contract' => ['nullable', 'string', Rule::in(IndiceDesPrix::CONTRATS)],
            'type' => ['nullable', 'string', Rule::in(array_keys(CompteursDuLieu::typesRegroupes()))],
        ];
    }

    /** @return array{0: string, 1: string|null}|null `[ville, quartier]` */
    public function lieu(): ?array
    {
        $place = $this->validated('place');
        if (! is_string($place) || $place === '') {
            return null;
        }
        $segments = explode('/', $place);

        return [$segments[0], $segments[1] ?? null];
    }

    public function contrat(): ?string
    {
        return $this->validated('contract');
    }

    public function groupe(): ?string
    {
        return $this->validated('type');
    }
}
