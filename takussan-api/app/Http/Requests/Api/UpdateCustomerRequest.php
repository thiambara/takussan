<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Concerns\ValidatesCustomerContactAndCriteria;
use App\Models\Customer;
use App\Models\CustomerNote;
use App\Models\Enums\CustomerPipelineStage;
use App\Models\Enums\CustomerStatus;
use App\Models\Enums\IdType;
use Illuminate\Support\Arr;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * TCK-305 — extrait de CustomerController::update(), où les règles étaient écrites en ligne.
 *
 * Deux conventions coexistaient pour le même geste : 120 `$request->validate()` inline contre
 * 65 FormRequest. Une contrainte métier ne pouvait pas être revue sans d'abord chercher laquelle
 * des deux l'endpoint avait retenue. `scripts/check-inline-validation.mjs` (Repo CI) casse
 * désormais sur tout `validate()` rouvert dans un contrôleur.
 */
class UpdateCustomerRequest extends BaseFormRequest
{
    use ValidatesCustomerContactAndCriteria {
        prepareForValidation as normalizeContact;
    }

    /**
     * TCK-591 (verif-591 passe 2, N4) — les critères appartiennent au personnel, en écriture comme en
     * lecture (m2). Pour un autre appelant (le bailleur auteur de la fiche), leurs clés sont
     * IGNORÉES : il ne les voit pas, et son formulaire les renvoyait vides, ce qui effaçait ceux que
     * l'agent avait saisis.
     */
    protected function prepareForValidation(): void
    {
        $this->normalizeContact();

        $customer = $this->route('customer');
        $user = $this->user();
        if ($customer instanceof Customer && $user !== null && ! $customer->criteriaBelongTo($user)) {
            $this->replace(Arr::except($this->all(), Customer::CRITERIA_FIELDS));
        }
    }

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
        return $this->user()?->can('update', $this->route('customer')) === true;
    }

    /**
     * TCK-1753 (P147.06) — l'édition ne pose que `active` et `inactive` : rien ne lit `blocked` ni
     * `deleted` (seul `active` l'est, par le pipeline et le rapprochement), et un client « supprimé »
     * qui reste dans la liste trompe l'agent — la suppression a son geste, `destroy`. Le statut
     * COURANT de la fiche passe encore inchangé : le formulaire le renvoie, et une fiche déjà
     * `blocked` ou `deleted` se modifie sans réécriture de ses données.
     *
     * @return list<CustomerStatus>
     */
    private function settableStatuses(): array
    {
        $statuses = [CustomerStatus::Active, CustomerStatus::Inactive];
        $current = $this->route('customer') instanceof Customer ? $this->route('customer')->status : null;
        if ($current instanceof CustomerStatus && ! in_array($current, $statuses, true)) {
            $statuses[] = $current;
        }

        return $statuses;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            // TCK-1109 (P91.04) — les bornes des colonnes `varchar(255)`, comme
            // `emergency_contact_name` : au-delà, 422 sur la clé, et non le 500 de PostgreSQL.
            'first_name' => ['sometimes', 'string', 'max:255'],
            'last_name' => ['sometimes', 'string', 'max:255'],
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'id_type' => ['sometimes', 'nullable', Rule::enum(IdType::class)],
            // TCK-953 — la valeur doit tenir dans le `varchar(255)` du `down()` (ADR-0070 § 2).
            'id_number' => ['sometimes', 'nullable', 'string', 'max:100'],
            'occupation' => ['sometimes', 'nullable', 'string', 'max:255'],
            'pipeline_stage' => ['sometimes', Rule::enum(CustomerPipelineStage::class)],
            'status' => ['sometimes', Rule::enum(CustomerStatus::class)->only($this->settableStatuses())],
            'notes' => ['sometimes', 'nullable', 'string'],
            // TCK-083 — optional reason captured when transitioning to a
            // terminal stage (`converted`/`lost`). Persisted as a CustomerNote.
            'reason' => ['sometimes', 'nullable', 'string', 'max:5000'],
            ...$this->contactAndCriteriaRules('sometimes'),
        ];
    }

    /**
     * P209.03 (TCK-2067) — une borne de budget envoyée SEULE se compare à l'autre borne
     * enregistrée : `gte:budget_min` ne voit que la requête, et un `PATCH {budget_max: 100}`
     * passait sous un plancher de 500 000 (le client ne recevait plus aucun bien de
     * `ProspectMatcher`). Les deux bornes envoyées ensemble restent jugées par la règle partagée
     * avec la création ; une borne envoyée à `null` efface la contrainte.
     *
     * @return list<callable(Validator): void>
     */
    public function after(): array
    {
        return [function (Validator $validator): void {
            $customer = $this->route('customer');
            $avecMin = $this->has('budget_min');
            $avecMax = $this->has('budget_max');
            if (! $customer instanceof Customer || $avecMin === $avecMax || $validator->errors()->hasAny(['budget_min', 'budget_max'])) {
                return;
            }

            $min = $avecMin ? $this->input('budget_min') : $customer->budget_min;
            $max = $avecMax ? $this->input('budget_max') : $customer->budget_max;
            if (! is_numeric($min) || ! is_numeric($max) || (float) $max >= (float) $min) {
                return;
            }

            $avecMax
                ? $validator->errors()->add('budget_max', __('validation.gte.numeric', ['attribute' => 'budget max', 'value' => $min]))
                : $validator->errors()->add('budget_min', __('validation.lte.numeric', ['attribute' => 'budget min', 'value' => $max]));
        }];
    }
}
