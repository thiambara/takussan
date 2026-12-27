<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Concerns\ConvertitLesInstantsRecus;
use App\Models\Enums\Currency;
use App\Models\Enums\PaymentMethod;
use App\Models\Payout;
use App\Rules\InstantIso;
use App\Rules\JourIso;
use Illuminate\Validation\Rule;

/**
 * TCK-305 — extrait de PayoutController::store(), où les règles étaient écrites en ligne.
 *
 * Deux conventions coexistaient pour le même geste : 120 `$request->validate()` inline contre
 * 65 FormRequest. Une contrainte métier ne pouvait pas être revue sans d'abord chercher laquelle
 * des deux l'endpoint avait retenue. `scripts/check-inline-validation.mjs` (Repo CI) casse
 * désormais sur tout `validate()` rouvert dans un contrôleur.
 */
class StorePayoutRequest extends BaseFormRequest
{
    use ConvertitLesInstantsRecus;

    /**
     * TCK-528 — l'autorisation court ICI, avant la validation, comme pour les autres FormRequest
     * de TCK-305 : placée dans le contrôleur, un appelant sans la capacité recevrait 422 et le
     * détail des règles pour un corps mal formé, au lieu de 403.
     *
     * **Simple DÉLÉGATION** à `PayoutPolicy::create()` — la règle vit dans la policy. Cette
     * méthode rendait `true` : la capacité `payouts.create` n'était jugée nulle part.
     */
    public function authorize(): bool
    {
        return $this->user()?->can('create', Payout::class) === true;
    }

    /**
     * TCK-594 (ADR-0039 §3) — le brut n'est plus une saisie. `gross_amount`, `commission_amount`,
     * `fees_amount` sont `prohibited` : le service les recalcule depuis les pièces citées. `lease_id`
     * et `booking_id` le sont aussi — ils se déduisent des paiements. Au moins une pièce est exigée.
     *
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        $oneItem = 'required_without_all:lease_payment_ids,booking_payment_ids,service_provider_bill_ids,late_fee_lease_payment_ids,invoice_ids';

        return [
            'landlord_id' => ['required', 'integer', 'exists:users,id'],
            'agency_id' => ['nullable', 'integer', 'exists:agencies,id'],
            'lease_payment_ids' => ['nullable', 'array', 'max:500', $oneItem],
            'lease_payment_ids.*' => ['integer', 'distinct'],
            'booking_payment_ids' => ['nullable', 'array', 'max:500', $oneItem],
            'booking_payment_ids.*' => ['integer', 'distinct'],
            // P281.10 (TCK-3477) — la borne des trois autres listes : la préparation propose toutes les factures dues.
            'service_provider_bill_ids' => ['nullable', 'array', 'max:500', $oneItem],
            'service_provider_bill_ids.*' => ['integer', 'distinct'],
            // P206.01 — les lignes de loyer dont la pénalité de retard réglée est reversée.
            'late_fee_lease_payment_ids' => ['nullable', 'array', 'max:500', $oneItem],
            'late_fee_lease_payment_ids.*' => ['integer', 'distinct'],
            // P355.01, P355.04 — l'indemnité de départ et la part retenue sur la caution, par leur facture réglée.
            'invoice_ids' => ['nullable', 'array', 'max:500', $oneItem],
            'invoice_ids.*' => ['integer', 'distinct'],
            'payout_method_id' => ['nullable', 'integer'],
            'lease_id' => ['prohibited'],
            'booking_id' => ['prohibited'],
            'gross_amount' => ['prohibited'],
            'commission_amount' => ['prohibited'],
            'fees_amount' => ['prohibited'],
            // P283.03 (TCK-3481) — le net LU à la préparation : une condition, jamais un montant écrit.
            'expected_net' => ['nullable', 'numeric'],
            'period_start' => ['nullable', 'date', new JourIso],
            'period_end' => ['nullable', 'date', new JourIso, 'after_or_equal:period_start'],
            'currency' => ['nullable', Rule::enum(Currency::class)],
            'payment_method' => ['nullable', Rule::enum(PaymentMethod::class)],
            'scheduled_at' => ['nullable', 'date', new InstantIso],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }

    /** TCK-2743 — {@see ConvertitLesInstantsRecus}. */
    protected function instantsRecus(): array
    {
        return ['scheduled_at'];
    }
}
