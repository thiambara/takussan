<?php

namespace App\Services\Messaging;

use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Enums\ConversationType;
use App\Models\Enums\ParticipantRole;

/**
 * P252.05 (TCK-3102, décision du porteur du 2026-12-23) — LA règle de qui entre ou revient dans un fil, pour
 * ses trois chemins : le groupe ({@see GroupConversationService}), la salle ({@see SallesDuFil}) et le fil de
 * prospect transmis ({@see PropertyConversationResolver}). Chacun remettait ses propres colonnes à zéro.
 *
 *  - un revenant repart à neuf : rappel, « Traité », sourdine et archivage levés ;
 *  - l'historique est déjà lu à l'arrivée dans un groupe, et au retour dans un groupe ou une salle : ce qui
 *    s'est écrit sans lui n'est pas « non lu » (TCK-861) ;
 *  - il reste non lu pour qui reprend un fil de prospect (il doit y répondre), et pour un nouveau membre de
 *    salle.
 */
final class EntreeDansLeFil
{
    /**
     * `false` si la personne est déjà participante active : rien n'est touché. L'appelant tient le verrou de la
     * conversation. Un retour passe par le MODÈLE, jamais par une écriture de masse : c'est ce qui signale la
     * composition du fil (TCK-2955, `ConversationParticipant`).
     */
    public static function entrer(Conversation $fil, int $userId): bool
    {
        $ligne = ConversationParticipant::query()
            ->where('conversation_id', $fil->getKey())
            ->where('user_id', $userId)
            ->first();
        if ($ligne !== null && $ligne->left_at === null) {
            return false;
        }

        $dejaLu = match (true) {
            ConversationAccess::isProspectThread($fil) => false,
            $fil->type === ConversationType::Group => true,
            default => $ligne !== null,
        };
        $entree = [
            'role' => ParticipantRole::Member->value,
            'joined_at' => now(),
            'last_read_at' => $dejaLu ? now() : null,
        ];

        if ($ligne === null) {
            $fil->participants()->attach($userId, $entree);
        } else {
            $ligne->forceFill($entree + [
                'left_at' => null,
                'archived_at' => null,
                'is_muted' => false,
                'snoozed_until' => null,
                'handled_at' => null,
            ])->save();
        }

        return true;
    }
}
