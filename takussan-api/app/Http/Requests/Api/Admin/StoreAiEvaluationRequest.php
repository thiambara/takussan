<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Models\Enums\AiModelRole;
use App\Rules\FournisseurSelectionnable;
use App\Rules\IdentifiantDeModele;
use App\Services\Ai\AiLinkTimeouts;
use Illuminate\Validation\Rule;

/** TCK-2385 — le candidat à évaluer pour un rôle. */
class StoreAiEvaluationRequest extends BaseFormRequest
{
    /** Même raison qu'`UpdateAiRoleRequest::authorize()`. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'role' => ['required', Rule::enum(AiModelRole::class)],
            'provider' => ['required', 'string', new FournisseurSelectionnable],
            'model' => ['required', 'string', 'max:255', new IdentifiantDeModele],
            // P274.03 — les maillons joués de la chaîne visée : le candidat est jugé avec le délai qu'elle lui laisse.
            'chain_length' => ['nullable', 'integer', 'min:1', 'max:'.AiLinkTimeouts::MAX_LINKS],
            'max_tokens' => ['nullable', 'integer', 'min:1', 'max:128000'],
        ];
    }
}
