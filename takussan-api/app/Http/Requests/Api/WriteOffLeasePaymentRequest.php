<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;

/**
 * P345.04 — la règle vit dans `LeasePolicy::writeOffPayment`, appelée ici pour qu'un appel non autorisé et mal formé rende
 * 403, jamais 422.
 */
class WriteOffLeasePaymentRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('writeOffPayment', $this->route('payment')?->lease) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['reason' => ['required', 'string', 'max:500']];
    }
}
