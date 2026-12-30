<?php

namespace App\Services\Messaging;

use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Message;
use App\Models\User;

/**
 * P252.04 (TCK-3106, décision du porteur du 2026-12-23) — « Lu » veut dire AFFICHÉ : la lecture avance au
 * dernier message que l'écran montrait, jamais à l'heure de l'appel. Un message arrivé entre-temps garde son
 * « non lu », et son auteur ne voit pas « Lu ». Vaut pour `PUT …/read` et pour la réponse
 * ({@see ConversationWriter::post()}).
 */
final class LectureDuFil
{
    /**
     * Avance `last_read_at` au `created_at` du dernier message du fil jusqu'à `$dernierAffiche` compris ; ne
     * recule jamais. Rend vrai si la lecture a avancé.
     *
     * L'identifiant est une POSITION dans le fil, pas un message à retrouver : un message affiché puis supprimé,
     * ou devenu illisible, ne refuse ni la lecture ni la réponse. Une seule écriture conditionnelle : deux
     * onglets qui lisent en même temps ne se font pas reculer l'un l'autre.
     */
    public static function avancer(Conversation $fil, User $lecteur, int $dernierAffiche): bool
    {
        $instant = Message::withTrashed()
            ->where('conversation_id', $fil->getKey())
            ->where('id', '<=', $dernierAffiche)
            ->max('created_at');
        if ($instant === null) {
            return false;
        }

        return ConversationParticipant::query()
            ->where('conversation_id', $fil->getKey())
            ->where('user_id', $lecteur->getKey())
            ->where(fn ($q) => $q->whereNull('last_read_at')->orWhere('last_read_at', '<', $instant))
            ->update(['last_read_at' => $instant]) > 0;
    }
}
