<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use Illuminate\Validation\Rule;

class StoreDataExportRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() ?? false;
    }

    public function rules(): array
    {
        return [
            'reason' => ['required', 'string', Rule::in(['support', 'legal_request', 'user_inquiry', 'other'])],
            // TCK-3081 — « Préparer l'export de ses données » depuis une demande de droits : l'export lui répond.
            'privacy_request_id' => ['sometimes', 'nullable', 'integer'],
        ];
    }
}
