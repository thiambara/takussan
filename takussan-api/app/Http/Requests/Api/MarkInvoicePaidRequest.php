<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Concerns\ConvertitLesInstantsRecus;
use App\Models\Enums\PaymentMethod;
use App\Rules\InstantIso;
use Illuminate\Validation\Rule;

/** P349.05 — `POST invoices/{invoice}/mark-paid` : le règlement reçu, son moyen et sa date, au plus tard maintenant. */
class MarkInvoicePaidRequest extends BaseFormRequest
{
    use ConvertitLesInstantsRecus;

    public function authorize(): bool
    {
        return $this->user()?->can('markPaid', $this->route('invoice')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'paid_at' => ['nullable', 'date', new InstantIso, 'before_or_equal:now'],
            'payment_method' => ['nullable', Rule::enum(PaymentMethod::class)],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['paid_at.before_or_equal' => __('validation.rules.encaissement_futur')];
    }

    /** TCK-2743 — {@see ConvertitLesInstantsRecus}. */
    protected function instantsRecus(): array
    {
        return ['paid_at'];
    }
}
