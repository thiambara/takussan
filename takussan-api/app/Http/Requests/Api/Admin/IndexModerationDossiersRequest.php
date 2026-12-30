<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Services\Admin\UnifiedModerationService;
use Illuminate\Validation\Rule;

/**
 * TCK-3050 — `GET /api/admin/moderation/dossiers` : la file en dossiers, un par objet jugé.
 * `filter[type]` est l'onglet ; `filter[source]` le filtre « Source » des biens ; `filter[status]`
 * le filtre « État » des avis, dont `hidden`, les avis masqués que la file ne montre pas d'elle-même (TCK-3674).
 */
class IndexModerationDossiersRequest extends BaseFormRequest
{
    /** La route est gardée par `super-admin` et le geste `platform.moderation.view`. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'filter.type' => ['nullable', Rule::in(['property', 'review'])],
            'filter.source' => ['nullable', Rule::in(['pending_review', 'report', 'duplicate'])],
            'filter.status' => ['nullable', Rule::in(['pending', 'flagged', 'hidden'])],
            'filter.agency_id' => ['nullable', 'integer', 'min:1'],
            'sort' => ['nullable', Rule::in(UnifiedModerationService::DOSSIER_SORTS)],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ];
    }
}
