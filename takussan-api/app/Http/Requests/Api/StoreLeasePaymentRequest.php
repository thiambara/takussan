<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentMethod;
use App\Rules\JourIso;
use App\Services\Maintenance\CurrencyUnit;
use Illuminate\Validation\Rule;

/**
 * TCK-305 — extrait de LeasePaymentController::store(), où les règles étaient écrites en ligne.
 *
 * Deux conventions coexistaient pour le même geste : 120 `$request->validate()` inline contre
 * 65 FormRequest. Une contrainte métier ne pouvait pas être revue sans d'abord chercher laquelle
 * des deux l'endpoint avait retenue. `scripts/check-inline-validation.mjs` (Repo CI) casse
 * désormais sur tout `validate()` rouvert dans un contrôleur.
 */
class StoreLeasePaymentRequest extends BaseFormRequest
{
    /**
     * TCK-305 — l'autorisation court ICI, avant la validation.
     *
     * Le contrôleur autorisait avant de valider ; un FormRequest valide avant le corps du
     * contrôleur, ce qui rendait 422 là où l'API rendait 403 pour un appel à la fois non
     * autorisé et mal formé. `authorize()` rétablit l'ordre d'origine.
     *
     * **Simple DÉLÉGATION** : la règle vit dans sa policy, cette méthode ne fait que l'invoquer —
     * aucune règle d'autorisation n'a migré ici (AC4).
     */
    public function authorize(): bool
    {
        // TCK-587 — `recordPayment` et non plus `update` : encaisser exige `payments.record` pour le
        // personnel, et le bailleur du bail le peut toujours (`LeasePolicy::recordPayment`).
        return $this->user()?->can('recordPayment', $this->route('lease')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            // P46.05 (TCK-958) — une ligne à 0 n'est rien à encaisser, et une caution rendue ne se
            // crée pas ici : rattachée à aucun reversement, `mark-paid` la refuse, et elle restait
            // `pending` pour toujours. Elle naît du reversement de caution.
            // TCK-1920 (P170.04) — borné au maximum de la colonne `decimal(14,2)` : au-delà,
            // PostgreSQL rendait `numeric field overflow`, une 500.
            'amount' => ['required', 'numeric', 'gt:0', 'max:'.CurrencyUnit::MAX_COLUMN],
            'payment_method' => ['nullable', Rule::enum(PaymentMethod::class)],
            // TCK-4062 — une part du prix d'une vente se saisit reçue, par `sale-payments`.
            'payment_type' => ['required', Rule::enum(LeasePaymentType::class)->except([LeasePaymentType::DepositRefund, LeasePaymentType::SalePrice])],
            'period_start' => ['required', 'date', new JourIso],
            'period_end' => ['required', 'date', new JourIso, 'after_or_equal:period_start'],
            'due_date' => ['nullable', 'date', new JourIso],
            'notes' => ['nullable', 'string'],
            // TCK-681 (P13.01) — la création n'écrit qu'une échéance en attente : un loyer reçu se
            // règle par `mark-paid`. Retiré en silence, `paid_at` laissait croire à l'écran qu'il
            // avait enregistré un paiement.
            'paid_at' => ['prohibited'],
        ];
    }
}
