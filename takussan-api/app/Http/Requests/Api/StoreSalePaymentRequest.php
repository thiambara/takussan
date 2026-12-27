<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Concerns\ConvertitLesInstantsRecus;
use App\Models\Enums\PaymentMethod;
use App\Rules\InstantIso;
use App\Services\Maintenance\CurrencyUnit;
use Illuminate\Validation\Rule;

/** TCK-4062 (ADR-0174) — une part du prix d'une vente, saisie reçue ; le droit est celui de tout encaissement du contrat. */
class StoreSalePaymentRequest extends BaseFormRequest
{
    use ConvertitLesInstantsRecus;

    public function authorize(): bool
    {
        return $this->user()?->can('recordPayment', $this->route('lease')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'amount' => ['required', 'numeric', 'gt:0', 'max:'.CurrencyUnit::MAX_COLUMN],
            'paid_at' => ['nullable', 'date', new InstantIso, 'before_or_equal:now'],
            'payment_method' => ['nullable', Rule::enum(PaymentMethod::class)],
            'transaction_id' => ['nullable', 'string', 'max:255'],
        ];
    }

    /** @return array<string, string> */
    public function messages(): array
    {
        return ['paid_at.before_or_equal' => __('validation.rules.encaissement_futur')];
    }

    protected function instantsRecus(): array
    {
        return ['paid_at'];
    }
}
