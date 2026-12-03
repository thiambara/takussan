<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Rules\InstantIso;

class ReportExportRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'format' => ['required', 'in:csv,xlsx'],
            'metric' => ['nullable', 'in:agencies,users,listings'],
            'period' => ['nullable', 'in:7d,30d,90d,3m,6m,12m'], // TCK-3047 — 7d : le parcours
            'granularity' => ['nullable', 'in:day,week,month'],
            'cohort_basis' => ['nullable', 'in:signup_month'],
            'depth' => ['nullable', 'integer', 'min:1', 'max:24'],
            // TCK-361 — l'export suit l'écran : la plage libre doit pouvoir l'accompagner.
            'starts_at' => ['nullable', 'date', new InstantIso, 'required_with:ends_at'],
            'ends_at' => ['nullable', 'date', new InstantIso, 'required_with:starts_at'],
        ];
    }
}
