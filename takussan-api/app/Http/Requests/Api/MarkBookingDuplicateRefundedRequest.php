<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Services\Booking\BookingMoneyAccess;

/**
 * TCK-3742 (P320.02) — « Doublon remboursé » : la règle vit dans `BookingMoneyAccess::canRefund`, appelée ici pour qu'un
 * appel non autorisé et mal formé rende 403, jamais 422.
 */
class MarkBookingDuplicateRefundedRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        $booking = $this->route('payment')?->booking;
        $user = $this->user();

        return $user !== null && $booking !== null && BookingMoneyAccess::canRefund($user, $booking);
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }
}
