<?php

namespace App\Http\Requests\Api;

/**
 * TCK-3699 — l'autorisation de {@see LeaseDefaultsRequest} : qui ouvre un bail sur ce bien, un bien absent rendant le même 403.
 */
class LeaseTenantOptionsRequest extends LeaseDefaultsRequest
{
    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'property_id' => ['required', 'integer'],
            'search' => ['nullable', 'string', 'max:100'],
        ];
    }
}
