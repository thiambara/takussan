<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;

/**
 * TCK-3047 — `GET /api/admin/reports/month?month=YYYY-MM` : le rapport du mois. Le geste (`platform.reports.view`)
 * est porté par le groupe de routes ; un mois futur est refusé par le service, qui seul connaît l'heure de Dakar.
 */
class MonthReportingRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'month' => ['nullable', 'string', 'regex:/^\d{4}-(0[1-9]|1[0-2])$/'],
        ];
    }
}
