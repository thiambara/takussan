<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Services\Admin\PropertyCatalog;
use Illuminate\Validation\Rule;

/**
 * TCK-3053 — `GET /api/admin/properties` : le catalogue des biens de la console. Seul `filter[trust]` se valide ici ;
 * les autres filtres, le tri et les champs épars passent par `Property::buildQuery()`, qui refuse ce qu'il ne connaît
 * pas (400).
 */
class IndexPropertyCatalogRequest extends BaseFormRequest
{
    /** La route est gardée par `super-admin` et ne déclare aucun geste : `super_admin` seul. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'filter.trust' => ['nullable', 'string', Rule::in(PropertyCatalog::TRUST_FILTERS)],
        ];
    }
}
