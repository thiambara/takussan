<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use Illuminate\Validation\Rule;

/**
 * TCK-3045 — la liste transverse des abonnements (`GET /api/admin/subscriptions`). Filtres et tri en
 * LISTE BLANCHE : une clé ou une valeur hors liste rend 422 avant tout accès au modèle (un nom venu
 * de l'URL n'est jamais appelé).
 */
class IndexAgencySubscriptionRequest extends BaseFormRequest
{
    /** Les statuts d'un abonnement non terminé — ceux que la liste montre. */
    public const STATUTS = ['trialing', 'active', 'past_due', 'suspended'];

    public const TRIS = ['agency', '-agency', 'current_period_end', '-current_period_end', 'status', '-status'];

    /** La route est gardée par `super-admin` (super_admin seul) : `BaseFormRequest` refuse par défaut. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'filter' => ['sometimes', 'array:status,plan_id,search'],
            'filter.status' => ['nullable', Rule::in(self::STATUTS)],
            'filter.plan_id' => ['nullable', 'integer', 'min:1'],
            'filter.search' => ['nullable', 'string', 'max:255'],
            'sort' => ['nullable', Rule::in(self::TRIS)],
            'page' => ['nullable', 'integer', 'min:1'],
        ];
    }
}
