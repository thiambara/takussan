<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;

/** P349.06 — la règle vit dans `BookingPaymentPolicy::annul`, jugée avant le corps. */
class AnnulBookingPaymentRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('annul', $this->route('payment')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['reason' => ['required', 'string', 'max:500']];
    }
}
