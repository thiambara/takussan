<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Concerns\ConvertitLesInstantsRecus;
use App\Rules\InstantIso;

class AssignAgencySubscriptionRequest extends BaseFormRequest
{
    use ConvertitLesInstantsRecus;

    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'plan_id' => ['required', 'integer', 'exists:plans,id'],
            'trial_ends_at' => ['nullable', 'date', new InstantIso, 'after:now'],
            'overrides' => ['nullable', 'array'],
            'overrides.platform_fee_pct' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'overrides.platform_fee_cap_xof' => ['nullable', 'integer', 'min:1', 'max:999999999'],
            'overrides.limits' => ['nullable', 'array'],
            'overrides.limits.max_active_listings' => ['nullable', 'integer', 'min:0'],
            'overrides.limits.max_agents' => ['nullable', 'integer', 'min:0'],
            'overrides.limits.max_branches' => ['nullable', 'integer', 'min:0'],
        ];
    }

    /** TCK-2743 — {@see ConvertitLesInstantsRecus}. */
    protected function instantsRecus(): array
    {
        return ['trial_ends_at'];
    }
}
