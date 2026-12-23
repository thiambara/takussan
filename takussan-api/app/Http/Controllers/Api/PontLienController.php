<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Conversation\StorePontLienRequest;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\User;
use App\Services\Pont\LiensDAction;
use Illuminate\Http\JsonResponse;

/**
 * TCK-3175 (ADR-0132, amendement du 2026-12-23, point 4) — « Renvoyer le lien » : un lien d'action qui n'est pas arrivé
 * repart, à la main de l'agence seule. Refus 422 à code `pont.*`.
 */
class PontLienController extends Controller
{
    public function store(StorePontLienRequest $request, Conversation $conversation, LiensDAction $liens): JsonResponse
    {
        $porteur = Message::query()->where('conversation_id', $conversation->id)->find((int) $request->validated('message_id'));
        $cible = User::query()->find((int) $request->validated('user_id'));
        $code = match (true) {
            $cible === null => 'pont.not_participant',
            $porteur === null => 'pont.link_not_resendable',
            default => $liens->renvoyer($conversation, $cible, $porteur),
        };
        abort_code_if($code !== null, 422, (string) $code);

        return $this->json(['data' => ['statut' => 'ok']], 201);
    }
}
