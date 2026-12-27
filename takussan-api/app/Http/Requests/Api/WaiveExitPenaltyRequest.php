<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;

/** P355.02 — la règle vit dans `LeasePolicy::waiveExitPenalty` ; un appel non autorisé et mal formé rend 403, jamais 422. */
class WaiveExitPenaltyRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('waiveExitPenalty', $this->route('lease')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['reason' => ['required', 'string', 'max:500']];
    }
}
