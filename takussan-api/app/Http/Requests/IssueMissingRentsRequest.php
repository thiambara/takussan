<?php

namespace App\Http\Requests;

/** ADR-0152 § 5 (P324.02, TCK-3758) — les mois signalés sans loyer que l'agence choisit d'émettre. */
class IssueMissingRentsRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('recordPayment', $this->route('lease')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'months' => ['required', 'array', 'min:1', 'max:120'],
            'months.*' => ['required', 'string', 'distinct', 'date_format:Y-m'],
        ];
    }
}
