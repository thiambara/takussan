<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;

/**
 * TCK-3742 (P320.02) — « Doublon remboursé » : la règle vit dans `InvoicePolicy::refundDuplicate`, appelée ici pour qu'un
 * appel non autorisé et mal formé rende 403, jamais 422.
 */
class MarkInvoiceDuplicateRefundedRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('refundDuplicate', $this->route('invoice')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }
}
