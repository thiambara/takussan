<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;

/** TCK-3704 (P314.03) — changer « Refacturer au bailleur » après la validation : par qui peut valider. */
class RechargeServiceProviderBillRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('manage', $this->route('serviceProviderBill')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'rechargeable_to_landlord' => ['required', 'boolean'],
        ];
    }
}
