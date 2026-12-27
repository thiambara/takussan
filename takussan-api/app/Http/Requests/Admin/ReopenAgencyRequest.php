<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\BaseFormRequest;

/** TCK-3738 (P318.06) — `POST /api/admin/agencies/{agency}/reopen` : rouvrir une agence fermée. Au seul `super_admin`, avec un motif journalisé. */
class ReopenAgencyRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['reason' => ['required', 'string', 'max:1000']];
    }
}
