<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Rules\JourIso;

class ClosePlatformPayoutPeriodRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'agency_id' => ['nullable', 'integer', 'exists:agencies,id'],
            // TCK-4095 (P395.02) — une période à venir close d'avance empêchait de clore la vraie à sa date (409).
            'period_end' => ['required', 'date', new JourIso, 'before_or_equal:today'],
            // TCK-3043 — l'empreinte de l'aperçu lu : la clôture refuse (409) un plan qui a changé.
            'expected_fingerprint' => ['nullable', 'string', 'size:64'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['period_end.before_or_equal' => __('validation.rules.fait_futur')];
    }
}
