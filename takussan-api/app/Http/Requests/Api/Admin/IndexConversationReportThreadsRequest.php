<?php

namespace App\Http\Requests\Api\Admin;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Conversation\ReportConversationRequest;
use App\Services\Admin\ConversationReportThreads;
use Illuminate\Validation\Rule;

/**
 * TCK-3051 — `GET /api/admin/conversation-reports` : les fils signalés. `filter[status]` (défaut
 * `open`), `filter[reason]`, `filter[agency_id]` (agence du fil), `sort` (défaut `oldest`).
 */
class IndexConversationReportThreadsRequest extends BaseFormRequest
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
            'filter.status' => ['nullable', Rule::in(ConversationReportThreads::STATUSES)],
            'filter.reason' => ['nullable', Rule::in(ReportConversationRequest::REASONS)],
            'filter.agency_id' => ['nullable', 'integer', 'min:1'],
            'sort' => ['nullable', Rule::in(ConversationReportThreads::SORTS)],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ];
    }
}
