<?php

namespace App\Http\Requests\Api\Commissions;

use App\Http\Requests\BaseFormRequest;

/** TCK-3710 (P314.08) — `POST /api/commissions/{id}/reopen` : le motif, que le bénéficiaire reçoit dans son avis. */
class ReopenCommissionRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->can('reopen', $this->route('commissionEntry')) === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['reason' => ['required', 'string', 'max:'.CancelCommissionRequest::REASON_MAX]];
    }
}
