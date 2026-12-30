<?php

namespace App\Http\Requests\Auth;

use App\Http\Requests\BaseFormRequest;
use App\Rules\MotDePasseSansOctetNul;

/** P296.06 (TCK-3602) — la preuve ; laquelle est attendue, le serveur le décide (`LinkedAccountController`). */
class LinkedAccountProofRequest extends BaseFormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /** @return array<string, list<string>> */
    public function rules(): array
    {
        return [
            'current_password' => ['sometimes', 'nullable', 'string', 'max:255', new MotDePasseSansOctetNul],
            'code' => ['sometimes', 'nullable', 'string', 'max:16'],
            'two_factor_code' => ['sometimes', 'nullable', 'string', 'max:16'],
        ];
    }
}
