<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Models\ConversationReport;
use Illuminate\Validation\Rule;

/**
 * TCK-3051 (ADR-0114 § 2, amendement du 2026-12-03) — la décision sur un fil signalé : une issue
 * déclarée, et son motif, requis pour toute issue autre que « sans suite ».
 */
class HandleConversationReportsRequest extends BaseFormRequest
{
    /** La route est gardée par `super-admin`, sans geste : `super_admin` seul (ADR-0047). */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'outcome' => ['required', 'string', Rule::in(ConversationReport::OUTCOMES)],
            'note' => [
                Rule::requiredIf(fn () => $this->input('outcome') !== ConversationReport::OUTCOME_DISMISSED),
                'nullable', 'string', 'max:1000',
            ],
        ];
    }
}
