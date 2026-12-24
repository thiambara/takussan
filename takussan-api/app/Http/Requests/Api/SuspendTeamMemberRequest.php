<?php

namespace App\Http\Requests\Api;

use App\Http\Requests\BaseFormRequest;
use App\Policies\AgencyPolicy;

/**
 * TCK-587 (ADR-0031 §2) — suspendre / réactiver un membre de l'agence de la route.
 *
 * Délégation à {@see AgencyPolicy::suspendMember()}, que `profiles/{p}/suspend` juge aussi (TCK-3476).
 */
class SuspendTeamMemberRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('suspendMember', $this->route('agency')) === true;
    }

    /** @return array<string, array<int, mixed>> */
    public function rules(): array
    {
        return [];
    }
}
