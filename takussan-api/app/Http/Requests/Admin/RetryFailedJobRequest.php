<?php

namespace App\Http\Requests\Admin;

use App\Http\Requests\BaseFormRequest;

/**
 * TCK-3071 — `POST /api/admin/jobs/failed/{id}/retry` : `force` (« Rejouer quand même ») passe outre le refus d'une
 * tâche dont le rejeu n'est pas sûr. L'autorisation est portée par le middleware `super-admin` du groupe.
 */
class RetryFailedJobRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    public function rules(): array
    {
        return ['force' => ['sometimes', 'boolean']];
    }

    public function force(): bool
    {
        return (bool) ($this->validated()['force'] ?? false);
    }
}
