<?php

namespace App\Http\Requests\Agency;

use App\Http\Requests\BaseFormRequest;
use App\Services\Agency\TracesDuPartant;
use Illuminate\Validation\Rule;

/**
 * Le retrait d'un membre : l'aveu `leave_unassigned` (TCK-591), le sort de ses invitations d'équipe (P275.06, TCK-3339)
 * et de ses liens de partage (P275.07, TCK-3341).
 *
 * TCK-612 — tout se lit dans le CORPS seul, jamais dans la query : une URL réécrite (`…?leave_unassigned=1`) faisait
 * retirer un membre sans passation que personne n'avait choisi.
 */
class RetirerUnMembreRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()->can('removeMember', $this->route('agency'));
    }

    /** @return array<string, mixed> */
    public function validationData(): array
    {
        return ($this->isJson() ? $this->json() : $this->request)->all();
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [
            'leave_unassigned' => ['nullable', 'boolean'],
            'open_invitations' => ['nullable', Rule::in([TracesDuPartant::REPRENDRE, TracesDuPartant::REVOQUER])],
            'revoke_share_links' => ['nullable', 'boolean'],
        ];
    }
}
