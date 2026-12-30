<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;

/** P349.05 — `POST invoices/{invoice}/reopen` ; la règle vit dans `InvoicePolicy::reopen`, jugée avant le corps. */
class ReopenInvoiceRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('reopen', $this->route('invoice')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['reason' => ['required', 'string', 'max:500']];
    }
}
