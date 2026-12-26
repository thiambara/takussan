<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Models\Booking;
use App\Services\Booking\BookingMoneyAccess;

/** P349.08 — les mêmes droits que l'encaissement que cette lecture précède. */
class PaymentReferenceRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        $booking = $this->route('booking');
        if ($booking instanceof Booking) {
            return $this->user() !== null && BookingMoneyAccess::canRecordAsCollector($this->user(), $booking);
        }

        return $this->user()?->can('recordPayment', $this->route('lease')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['transaction_id' => ['required', 'string', 'max:255']];
    }
}
