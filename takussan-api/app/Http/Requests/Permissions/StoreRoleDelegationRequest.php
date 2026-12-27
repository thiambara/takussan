<?php

namespace App\Http\Requests\Permissions;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Concerns\ConvertitLesInstantsRecus;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Rules\InstantIso;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StoreRoleDelegationRequest extends BaseFormRequest
{
    use ConvertitLesInstantsRecus;

    /** TCK-818 (P22.04) — la policy que le contrôleur juge, invoquée avant la validation. */
    public function authorize(): bool
    {
        return $this->user()?->can('create', [RoleDelegation::class, $this->route('agency')]) === true;
    }

    public function rules(): array
    {
        $maxDuration = config('role_delegations.max_duration_days', 366);
        $maxEndDate = now()->addDays($maxDuration)->toIso8601String();

        return [
            'user_id' => ['required', 'integer', Rule::exists('users', 'id')->withoutTrashed()],
            'role' => ['required', 'string', Rule::in(config('role_delegations.delegable_roles', []))],
            'starts_at' => ['nullable', 'date', new InstantIso],
            'ends_at' => ['required', 'date', new InstantIso, 'after:starts_at', 'after_or_equal:today', "before_or_equal:$maxEndDate"],
            'reason' => ['nullable', 'string', 'max:500'],
        ];
    }

    public function withValidator(Validator $validator): void
    {
        $validator->after(function (Validator $v) {
            // TCK-1858 — un `user_id` que les règles ont refusé (`abc`, au-delà de `bigint`) ne
            // part pas à `User::find()` : PostgreSQL le rejetterait, et le 422 deviendrait un 500.
            if ($v->errors()->has('user_id')) {
                return;
            }

            $this->validateNotSelf($v);
            $this->validateBeneficiaryInAgency($v);
            $this->validateRoleNotPrimaryAdmin($v);
        });
    }

    private function validateNotSelf(Validator $validator): void
    {
        if ($this->user()->id === (int) $this->input('user_id')) {
            $validator->errors()->add('user_id', __('role_delegations.validation.self_delegation'));
        }
    }

    private function validateBeneficiaryInAgency(Validator $validator): void
    {
        $agency = $this->route('agency');
        $userId = $this->input('user_id');

        if (! $agency || ! $userId) {
            return;
        }

        $user = User::find($userId);
        if ($user && $user->agency_id !== $agency->id) {
            $validator->errors()->add('user_id', __('role_delegations.validation.user_not_in_agency'));
        }
    }

    private function validateRoleNotPrimaryAdmin(Validator $validator): void
    {
        $agency = $this->route('agency');
        $userId = $this->input('user_id');
        $role = $this->input('role');

        if (! $agency || ! $userId || $role !== 'agency_admin') {
            return;
        }

        if ($agency->primary_admin_id === (int) $userId) {
            $validator->errors()->add('role', __('role_delegations.validation.already_primary_admin'));
        }
    }

    /**
     * TCK-656 — `required`, `after` et `max` n'ont pas de surcharge : le message par défaut et
     * `validation.attributes` nomment le champ dans la langue de la requête. Les surcharges
     * retirées y injectaient un nom français (« The utilisateur field is required. »).
     */
    public function messages(): array
    {
        return [
            'role.in' => __('role_delegations.validation.non_delegable_role'),
            'ends_at.before_or_equal' => __('role_delegations.validation.max_duration'),
        ];
    }

    /**
     * TCK-2743 — {@see ConvertitLesInstantsRecus}.
     * `ends_at` n'est pas ici : il passe par `FinInclusive::de()`, qui convertit l'instant explicite
     * et garde la fin du jour d'une date seule.
     */
    protected function instantsRecus(): array
    {
        return ['starts_at'];
    }
}
