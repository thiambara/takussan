<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Services\Admin\IntegrationService;
use Illuminate\Validation\Rule;

/**
 * TCK-3076 — les filtres de `GET admin/integrations` : agence, fournisseur, état. L'accès est tenu par le middleware
 * `super-admin` du namespace ; ce contrôleur n'autorisait rien avant de valider.
 */
class IndexIntegrationsRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'filter' => ['sometimes', 'array'],
            'filter.agency_id' => ['sometimes', 'nullable', 'integer', 'min:1'],
            'filter.provider' => ['sometimes', 'nullable', 'string', 'max:64'],
            'filter.status' => ['sometimes', 'nullable', 'string', Rule::in(IntegrationService::STATUSES)],
        ];
    }

    /** @return array{agency_id:?int,provider:?string,status:?string} */
    public function filters(): array
    {
        $filter = $this->validated('filter') ?? [];

        return [
            'agency_id' => isset($filter['agency_id']) ? (int) $filter['agency_id'] : null,
            'provider' => isset($filter['provider']) ? (string) $filter['provider'] : null,
            'status' => isset($filter['status']) ? (string) $filter['status'] : null,
        ];
    }
}
