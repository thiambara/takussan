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
            'period_end' => ['required', 'date', new JourIso],
            // TCK-3043 — l'empreinte de l'aperçu lu : la clôture refuse (409) un plan qui a changé.
            'expected_fingerprint' => ['nullable', 'string', 'size:64'],
        ];
    }
}
