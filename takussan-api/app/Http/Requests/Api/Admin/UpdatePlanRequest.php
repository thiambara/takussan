<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;

class UpdatePlanRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            // TCK-3045 (audit 10, décision 8a) — le code est la clé que lisent l'API et les rapports :
            // fixé à la création, il ne se modifie plus (422 `validation`).
            'code' => ['prohibited'],
            'label' => ['sometimes', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'monthly_price_xof' => ['sometimes', 'numeric', 'min:0'],
            'platform_fee_pct' => ['sometimes', 'numeric', 'min:0', 'max:100'],
            'platform_fee_cap_xof' => ['sometimes', 'nullable', 'integer', 'min:1', 'max:999999999'],
            'trial_days' => ['sometimes', 'integer', 'min:0', 'max:365'],
            'limits' => ['nullable', 'array'],
            'limits.max_active_listings' => ['nullable', 'integer', 'min:0'],
            'limits.max_agents' => ['nullable', 'integer', 'min:0'],
            'limits.max_branches' => ['nullable', 'integer', 'min:0'],
            'is_active' => ['sometimes', 'boolean'],
            'sort_order' => ['sometimes', 'integer', 'min:0', 'max:65535'],
        ];
    }
}
