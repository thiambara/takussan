<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;

/** P349.01 — la règle vit dans `LeasePolicy::annulPayment` : un appel non autorisé et mal formé rend 403, jamais 422. */
class AnnulLeasePaymentRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('annulPayment', $this->route('payment')?->lease) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['reason' => ['required', 'string', 'max:500']];
    }
}
