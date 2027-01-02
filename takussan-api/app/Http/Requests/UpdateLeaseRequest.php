<?php

namespace App\Http\Requests;

use App\Domain\Settings\EditablePlatformSettings;
use App\Http\Requests\Api\StoreLeaseRequest;
use App\Models\Enums\Currency;
use App\Models\Enums\EntryMonthBilling;
use App\Models\Enums\LeaseType;
use App\Models\Lease;
use App\Rules\JourIso;
use App\Rules\PersonnelDeLAgence;
use App\Services\Lease\EarlyTerminationService;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * TCK-087 — `PATCH /api/leases/{lease}` payload validator.
 *
 * Editable here: the late-fee config, the early-termination and rent-review terms frozen
 * with the contract (VERIF-596 N1), the deposit, payment day and end date of a draft (TCK-3624),
 * and, since TCK-595 (ADR-0049), the negotiator (`agent_id`) and the agency commission
 * (`commission_amount`); lifecycle changes (status, start date, monthly_rent…) flow through their
 * dedicated actions on `LeaseController` (activate) or
 * dedicated endpoints (`POST /leases/{lease}/renew` and `/early-termination`, `PATCH /leases/{lease}/rent` for rent reviews —
 * TCK-091).
 */
class UpdateLeaseRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            // TCK-3238 (P268.03) — jugée par `DeviseDuBail`, jamais réécrite.
            'currency' => ['sometimes', 'nullable', Rule::enum(Currency::class)],
            'late_fee_percent' => ['sometimes', 'nullable', 'numeric', 'between:0,50'],
            'late_fee_grace_days' => ['sometimes', 'nullable', 'integer', 'between:0,30'],
            // VERIF-596 passe 2 (N1) — termes imprimés et figés avec le contrat : modifiables tant
            // que le bail n'est pas signé, refusés ensuite (`lease.terms_locked`).
            'early_termination_penalty_months' => ['sometimes', 'nullable', 'integer', ...EditablePlatformSettings::reglesDeBornes(EarlyTerminationService::SETTING_KEY)], // TCK-2842
            'rent_review_max_pct' => ['sometimes', 'nullable', 'numeric', 'between:0,100'],
            // TCK-2906 — le préavis, terme imprimé : même régime (défige avant signature, 422 après).
            'notice_period_days' => ['sometimes', 'nullable', 'integer', 'between:'.StoreLeaseRequest::NOTICE_PERIOD_DAYS_MIN.','.StoreLeaseRequest::NOTICE_PERIOD_DAYS_MAX],
            // TCK-2679 — les charges, terme imprimé : même régime (défigent avant signature, 422 après).
            'monthly_charges' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            // TCK-3624 (P304.09) — aux bornes de `StoreLeaseRequest`, sur un brouillon seulement (`LeaseController::update()`).
            'payment_day' => ['sometimes', 'nullable', 'integer', 'between:1,28'],
            'entry_month_billing' => ['sometimes', Rule::enum(EntryMonthBilling::class)],
            'deposit_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            // TCK-3772 (P326.02, ADR-0151 § 2) — une vente n'a pas de fin ; `null` en retire une ancienne.
            'end_date' => ['bail', 'sometimes', Rule::prohibitedIf(fn (): bool => $this->route('lease')?->type === LeaseType::Sale),
                // TCK-4092 (P392.01) — une location saisonnière a une fin.
                Rule::requiredIf(fn (): bool => $this->route('lease')?->type === LeaseType::SeasonalRent), 'nullable', 'date', new JourIso, ...$this->apresLeDebut()],
            // TCK-595 (ADR-0049 §1, §2) — modifiables, mais le grand livre est figé à l'activation : une
            // correction après coup ne régénère aucune ligne, l'admin annule la ligne fausse.
            'commission_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'agent_id' => ['sometimes', 'nullable', 'integer', new PersonnelDeLAgence($this->leaseAgencyId())],
        ];
    }

    /**
     * TCK-091 — Reject `monthly_rent` (and `sale_price`) in the generic
     * PATCH payload so every rent change flows through the dedicated
     * rent-review endpoint (which enforces variation guards, journals
     * the change in the activity log, and notifies the tenant). The
     * error is reported on the actual offending key(s) so the frontend
     * can highlight the right field.
     */
    protected function passedValidation(): void
    {
        $offending = [];
        foreach (['monthly_rent', 'sale_price'] as $key) {
            if ($this->has($key)) {
                $offending[$key] = [__('messages.lease_rent_use_dedicated_endpoint')];
            }
        }

        if ($offending !== []) {
            throw ValidationException::withMessages($offending)->status(422);
        }
    }

    /**
     * @return array<string,string>
     */
    public function messages(): array
    {
        return [
            'end_date.prohibited' => __('errors.lease.sale_without_end_date'),
            'end_date.required' => __('errors.lease.seasonal_end_required'),
        ];
    }

    /** @return list<string> le début est celui du bail en base : le `PATCH` ne le change pas. */
    private function apresLeDebut(): array
    {
        $debut = $this->route('lease')?->start_date;

        return $debut === null ? [] : ['after:'.$debut->toDateString()];
    }

    /** TCK-595 — l'agence DU BIEN du bail, celle dont le négociateur doit être le personnel. */
    private function leaseAgencyId(): ?int
    {
        $lease = $this->route('lease');
        $agencyId = $lease instanceof Lease ? $lease->property()->value('agency_id') : null;

        return $agencyId !== null ? (int) $agencyId : null;
    }

    public function withValidator(Validator $validator): void
    {
        // No additional cross-field rules for now — keeping the hook so
        // future custom rules don't change the public signature.
    }
}
