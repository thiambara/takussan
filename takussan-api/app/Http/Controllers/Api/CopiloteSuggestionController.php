<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Conversation\DeciderUneSuggestionRequest;
use App\Services\Ai\SuggestionRecorder;
use Illuminate\Http\JsonResponse;
use LogicException;

/**
 * TCK-2975 (ADR-0131 § 3) — la décision du lecteur sur une proposition du copilote : `accepted`, `edited` (avec
 * `final`, dont le différentiel est gardé) ou `rejected`, une seule fois.
 *
 * - Seul le DEMANDEUR (`ai_calls.actor_id`), encore servi par la garde de TCK-2974 sur le fil de la suggestion,
 *   décide. Tout autre cas — collègue, suggestion d'un autre usage, fil disparu, garde retirée — rend 404, sans
 *   dire que la suggestion existe ({@see DeciderUneSuggestionRequest}).
 * - Une proposition purgée (`proposal = []`, 30 jours) ne se décide plus : 410.
 * - Rien n'est écrit dans le fil : le brouillon part par la route des messages, l'engagement par celle du lot 3.
 */
class CopiloteSuggestionController extends Controller
{
    public function decider(DeciderUneSuggestionRequest $request, SuggestionRecorder $recorder): JsonResponse
    {
        $user = $request->user();
        $ligne = $request->suggestion();
        abort_code_unless($ligne->proposal !== [] && $ligne->proposal !== null, 410, 'copilote.suggestion_purgee');

        try {
            $decidee = match ($request->validated('decision')) {
                'accepted' => $recorder->accept($ligne, $user),
                'edited' => $recorder->editSome($ligne, $request->valeurFinale(), $user),
                'rejected' => $recorder->reject($ligne, $user),
            };
        } catch (LogicException $e) {
            abort_code_unless($e->getMessage() !== 'ai.suggestion_already_decided', 409, 'copilote.deja_decidee');
            throw $e;
        }

        return $this->json(['data' => ['id' => (int) $decidee->id, 'decision' => $decidee->decision?->value]]);
    }
}
