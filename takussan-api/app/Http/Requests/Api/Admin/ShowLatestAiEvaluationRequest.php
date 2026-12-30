<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Models\Enums\AiModelRole;
use App\Rules\IdentifiantDeModele;
use Illuminate\Validation\Rule;

/** P274.05 — le couple dont on relit l'évaluation. Le fournisseur peut n'être plus sélectionnable : son résultat reste lisible. */
class ShowLatestAiEvaluationRequest extends BaseFormRequest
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
            'provider' => ['required', 'string', 'max:255'],
            'model' => ['required', 'string', 'max:255', new IdentifiantDeModele],
        ];
    }
}
