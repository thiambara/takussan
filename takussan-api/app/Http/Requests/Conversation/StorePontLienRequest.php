<?php

namespace App\Http\Requests\Conversation;

/**
 * TCK-3175 — `POST /api/conversations/{conversation}/pont/liens` : la même garde que l'invitation (personnel actif de
 * l'agence du fil ET participant actif, jamais sous impersonation).
 */
class StorePontLienRequest extends StorePontInvitationRequest
{
    /** @return array<string, mixed> */
    public function rules(): array
    {
        return [
            'message_id' => ['required', 'integer', 'min:1'],
            'user_id' => ['required', 'integer', 'min:1'],
        ];
    }
}
