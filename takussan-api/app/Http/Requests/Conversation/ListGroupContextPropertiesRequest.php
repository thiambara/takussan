<?php

namespace App\Http\Requests\Conversation;

use App\Http\Controllers\Api\ConversationContextController;
use App\Http\Requests\BaseFormRequest;

/**
 * TCK-3894 — `GET /api/conversations/context/properties` ({@see ConversationContextController::properties()}).
 *
 * Type `filter[conversation_id]` : une saisie mal formée est un 422, jamais le 500 de PostgreSQL
 * (`SQLSTATE[22P02]`), comme {@see ListGroupContextLeasesRequest}.
 */
class ListGroupContextPropertiesRequest extends BaseFormRequest
{
    /** Le périmètre vit dans le contrôleur (`PropertyPolicy::view()` en requête) ; la route exige une session. */
    public function authorize(): bool
    {
        return true;
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'filter.conversation_id' => ['sometimes', 'integer'],
        ];
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return [
            'filter.conversation_id' => __('messaging.attributes.conversation_filter'),
        ];
    }
}
