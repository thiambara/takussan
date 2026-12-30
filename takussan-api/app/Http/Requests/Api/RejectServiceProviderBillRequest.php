<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Support\VersionLue;

/** TCK-594 (ADR-0039 §8) — le rejet porte son motif. */
class RejectServiceProviderBillRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('manage', $this->route('serviceProviderBill')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'rejection_reason' => ['required', 'string', 'max:2000'],
            // P367.03 — la facture lue.
            'expected_version' => VersionLue::REGLES,
        ];
    }
}
