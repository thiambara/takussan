<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Models\Payout;

/**
 * P346.04 (TCK-4012 ; ADR-0039, amendement du 2026-10-24, point 2.9) — solder une reprise à la main : le droit de
 * préparer un reversement, et une note obligatoire (la référence du règlement reçu, ou son motif).
 */
class SettlePayoutClawbackRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('create', Payout::class) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'note' => ['required', 'string', 'max:2000'],
        ];
    }
}
