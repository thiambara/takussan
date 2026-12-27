<?php

namespace App\Http\Requests;

use App\Domain\Settings\EditablePlatformSettings;
use App\Http\Requests\Api\StoreLeaseRequest;
use App\Rules\JourIso;
use App\Services\Lease\EarlyTerminationService;

/**
 * TCK-089 — Validation du payload `POST /api/leases/{lease}/renew`.
 *
 * `tenant_id` et `property_id` sont strictement immuables — ils sont
 * marqués `prohibited` (422 si présents). Le reste est `sometimes`
 * pour permettre l'héritage du parent.
 *
 * NB : la chronologie effective (start_date/end_date après héritage du
 * parent) est validée côté service — la règle `after:start_date` ici ne
 * s'applique qu'au payload entrant et ne couvre pas le cas où seul
 * end_date est fourni (start_date est alors hérité de parent.end_date+1).
 */
class RenewLeaseRequest extends BaseFormRequest
{
    /**
     * TCK-816 (P22.01) — l'ability que le contrôleur juge, appelée ici pour que le refus précède la
     * validation : `true` sec rendait 422 et les noms des champs à un compte sans lien.
     */
    public function authorize(): bool
    {
        return $this->user()?->can('renew', $this->route('lease')) === true;
    }

    /**
     * @return array<string, array<int, mixed>>
     */
    public function rules(): array
    {
        return [
            'start_date' => ['sometimes', 'nullable', 'date', new JourIso],
            'end_date' => ['sometimes', 'nullable', 'date', new JourIso, 'after:start_date'],
            'monthly_rent' => ['sometimes', 'nullable', 'numeric', 'gt:0'], // TCK-4092 (P392.02)
            // TCK-2679 — renégociables comme le loyer ; absentes, héritées du parent.
            'monthly_charges' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'deposit_amount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'commission_rate' => ['sometimes', 'nullable', 'numeric', 'min:0', 'max:100'],
            'late_fee_percent' => ['sometimes', 'nullable', 'numeric', 'between:0,50'],
            'late_fee_grace_days' => ['sometimes', 'nullable', 'integer', 'between:0,30'],
            // VERIF-596 passe 3 (N1') — renégocier les termes figés au renouvellement est légitime ;
            // mêmes bornes que `UpdateLeaseRequest`. Absents, ils sont hérités du parent.
            'early_termination_penalty_months' => ['sometimes', 'nullable', 'integer', ...EditablePlatformSettings::reglesDeBornes(EarlyTerminationService::SETTING_KEY)], // TCK-2842
            'rent_review_max_pct' => ['sometimes', 'nullable', 'numeric', 'between:0,100'],
            'terms' => ['sometimes', 'nullable', 'string'],
            // P209.05 (TCK-2177) — la borne de la création : un renouvellement crée aussi un bail.
            'special_conditions' => ['sometimes', 'nullable', 'string', 'max:'.StoreLeaseRequest::SPECIAL_CONDITIONS_MAX],
            // Immutables côté avenant — pour changer de locataire / bien
            // il faut créer un nouveau bail racine.
            'tenant_id' => ['prohibited'],
            'property_id' => ['prohibited'],
            'landlord_id' => ['prohibited'],
        ];
    }
}
