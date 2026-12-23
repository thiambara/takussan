<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Models\Enums\ModerationReasonCode;
use Illuminate\Validation\Rule;

/**
 * TCK-3053 (décision 3a) — « Retirer du site… » : l'issue (`hide` masque sous verrou, `remove` verrouille puis
 * supprime), le motif CODÉ, et la précision libre, exigée pour `other` seul — les règles de la décision de la file
 * ({@see DecideModerationQueueRequest}).
 */
class WithdrawPropertyRequest extends BaseFormRequest
{
    /** La route est gardée par `super-admin` sans geste déclaré : `super_admin` seul. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'decision' => ['required', Rule::in(['hide', 'remove'])],
            'reason_code' => ['required', Rule::enum(ModerationReasonCode::class)],
            'reason' => ['nullable', 'string', 'max:1000', 'required_if:reason_code,other'],
        ];
    }
}
