<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\BaseFormRequest;
use Illuminate\Validation\Rule;

/**
 * TCK-3738 (P318.06) — `POST /api/admin/agencies/{agency}/administrator` : un membre de l'agence (`user_id`), ou une
 * personne du dehors (`email` et son nom), qui reçoit une invitation. L'un ou l'autre. Au seul `super_admin`, avec un motif.
 */
class NameAgencyAdministratorRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user()?->agitEnConsole() === true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'reason' => ['required', 'string', 'max:1000'],
            'user_id' => ['required_without:email', 'integer', Rule::exists('users', 'id')->withoutTrashed()],
            'email' => ['required_without:user_id', 'prohibits:user_id', 'email', 'max:255'],
            'first_name' => ['required_with:email', 'string', 'max:100'],
            'last_name' => ['required_with:email', 'string', 'max:100'],
        ];
    }
}
