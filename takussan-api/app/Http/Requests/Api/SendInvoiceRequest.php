<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Rules\JourIso;

/**
 * TCK-3625 (P299.08) — l'envoi d'un brouillon peut porter une nouvelle échéance : celle du brouillon est
 * peut-être passée, et `InvoiceService::send()` refuse alors l'envoi (`invoice.due_date_passed`).
 */
class SendInvoiceRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('send', $this->route('invoice')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'due_date' => [
                'nullable', 'date', new JourIso, 'after_or_equal:today',
                'after_or_equal:'.$this->route('invoice')->issue_date->toDateString(),
            ],
        ];
    }
}
