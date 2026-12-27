<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Models\BookingPayment;
use App\Models\Invoice;
use App\Models\LeasePayment;
use Illuminate\Validation\Rule;

/** ADR-0159, point 7 — la console constate qu'elle a rendu un doublon encaissé par la plateforme. */
class MarkPlatformDuplicateRefundedRequest extends BaseFormRequest
{
    public const TYPES = ['lease_payment' => LeasePayment::class, 'booking_payment' => BookingPayment::class, 'invoice' => Invoice::class];

    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'payable_type' => ['required', 'string', Rule::in(array_keys(self::TYPES))],
            'payable_id' => ['required', 'integer', 'min:1'],
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }
}
