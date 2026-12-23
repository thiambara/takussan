<?php

namespace App\Http\Requests\Conversation;

use App\Http\Requests\BaseFormRequest;
use App\Http\Requests\Concerns\AuthorizesTransitionally;
use App\Services\Messaging\LectureDuFil;

/**
 * P252.04 (TCK-3106) — `PUT /conversations/{conversation}/read` : `last_seen_message_id`, le dernier message que
 * l'écran montre ({@see LectureDuFil}). Absent, tout le fil est lu, comme avant.
 */
class MarkConversationReadRequest extends BaseFormRequest
{
    use AuthorizesTransitionally;

    public function authorize(): bool
    {
        return $this->isActiveParticipant($this->route('conversation'));
    }

    /** @return array<string, mixed> */
    public function rules(): array
    {
        return ['last_seen_message_id' => ['nullable', 'integer', 'min:1']];
    }
}
