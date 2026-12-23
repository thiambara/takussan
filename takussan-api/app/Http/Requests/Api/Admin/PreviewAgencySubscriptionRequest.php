<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;

/**
 * TCK-3080 (audit 09, chantier F) — `GET /api/admin/agencies/{agency}/subscription/preview?plan_id=` : ce que
 * l'attribution du plan FERAIT, sans rien écrire. `super_admin` seul (refus par défaut de la console).
 */
class PreviewAgencySubscriptionRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'plan_id' => ['required', 'integer', 'exists:plans,id'],
        ];
    }
}
