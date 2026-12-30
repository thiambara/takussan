<?php

namespace App\Jobs;

use App\Models\Agency;
use App\Models\Enums\MessageType;
use App\Models\Enums\MessageVisibility;
use App\Models\Message;
use App\Models\MessageRelay;
use App\Models\User;
use App\Services\Messaging\ConversationAccess;
use App\Services\Messaging\EquipeDuFil;
use App\Services\Pont\AccordDuPont;
use App\Services\Pont\JointsParLePont;
use App\Services\Pont\PersonneDuPont;
use App\Services\Pont\RelaisSortant;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;

/**
 * TCK-2981 (ADR-0132 § 4) — relaie UN message du fil vers UN destinataire joint par le pont, après le COMMIT (mis en
 * file par {@see NotifyNewMessageJob}, ou par l'accord qui vide l'attente : {@see AccordDuPont}).
 *
 * Relayé **seulement** : un `text`, `visibility = all`, écrit par le personnel actif de l'agence du fil. Une note
 * d'équipe, un avis système, le message d'un client ou d'un prestataire ne partent jamais — la garde est ICI, au
 * départ, et non seulement chez l'appelant : la file d'attente d'accord repasse par elle.
 *
 * TCK-3111 — une pièce ({@see self::PIECES}) du même personnel, vers une personne jointe, ne part pas : elle laisse la
 * trace `non_relaye`, que le personnel lit sous elle. Sans numéro : la réponse suivante ne se route pas dessus.
 *
 * Joint → l'envoi par l'ordre de repli ({@see RelaisSortant}) ; invitation sans réponse → un relais
 * `en_attente_accord`, qui partira à l'accord ; sinon rien.
 */
class RelayerMessageAuPont implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable;

    /** Les pièces qu'un participant envoie (photo, PDF, note vocale) : jamais relayées (ADR-0132 § 4). */
    public const PIECES = [MessageType::Image, MessageType::Document, MessageType::Audio];

    public int $tries = 1;

    public function __construct(
        public readonly int $messageId,
        public readonly int $userId,
        // TCK-2981 — le repli tardif d'un relais échoué après coup : les canaux qui suivent celui-ci, une fois.
        public readonly ?string $apres = null,
    ) {}

    public static function relayable(Message $message): bool
    {
        return $message->type === MessageType::Text && self::duPersonnelPourTous($message);
    }

    /** TCK-3111 — une pièce que le personnel croirait partie : elle se signale, elle ne s'envoie pas. */
    public static function signalable(Message $message): bool
    {
        return in_array($message->type, self::PIECES, true) && self::duPersonnelPourTous($message);
    }

    private static function duPersonnelPourTous(Message $message): bool
    {
        $fil = $message->conversation;
        $auteur = $message->sender;

        return $fil !== null && $auteur !== null
            && $message->visibility === MessageVisibility::All
            && EquipeDuFil::tiersLitLesNotes($auteur, $fil);
    }

    public function handle(JointsParLePont $joints, RelaisSortant $relais, PersonneDuPont $personnes): void
    {
        $message = Message::with(['conversation', 'sender'])->find($this->messageId);
        $destinataire = User::query()->find($this->userId);
        if ($message === null || $destinataire === null || ! (self::relayable($message) || self::signalable($message)) || (int) $message->sender_id === $destinataire->id) {
            return;
        }
        // TCK-3173 (ADR-0132, amendement du 2026-12-23) — rien ne part vers un compte bloqué, ni n'attend son rétablissement.
        if (PersonneDuPont::coupee($destinataire)) {
            return;
        }
        // TCK-3109 — l'échec tardif du dernier canal de l'ordre de repli : il n'y a plus rien à tenter, ni à écrire.
        if ($this->apres !== null && $relais->canauxApres($this->apres) === []) {
            return;
        }
        // TCK-3103 (ADR-0132 § 4) — on ne joint qu'un participant ACTIF, rejugé au départ : l'attente d'accord et le repli
        // tardif arrivent ici bien après l'écriture du message.
        if (! in_array((int) $destinataire->id, ConversationAccess::idsDesParticipantsActifs((int) $message->conversation_id), true)) {
            return;
        }
        $etat = $joints->etat($message->conversation, $destinataire->id);
        if ($etat === null) {
            return;
        }
        // Un seul relais par (message, destinataire) : un rejeu de la file ne renvoie rien.
        // Le repli tardif part une fois : seulement si le relais échoué est encore le seul.
        $deja = MessageRelay::query()->where('message_id', $message->id)->where('user_id', $destinataire->id)
            ->where('direction', MessageRelay::DIRECTION_OUT)->where('status', '!=', MessageRelay::STATUS_REPRIS)->count();
        if ($deja > ($this->apres === null ? 0 : 1)) {
            return;
        }
        $agence = EquipeDuFil::agence($message->conversation);
        // TCK-3171 — le numéro qui a accepté ou écrit en dernier ; nul avant l'accord.
        $telephone = $personnes->numero($destinataire);
        $base = [
            'purpose' => MessageRelay::PURPOSE_MESSAGE,
            'direction' => MessageRelay::DIRECTION_OUT,
            'message_id' => $message->id,
            'conversation_id' => $message->conversation_id,
            'agency_id' => $agence,
            'user_id' => $destinataire->id,
            'phone' => $telephone,
        ];
        if (self::signalable($message)) {
            $canal = $etat === JointsParLePont::JOINT ? $this->canalDe($message, $destinataire, $relais) : null;
            if ($canal !== null) {
                MessageRelay::query()->create(['phone' => null, 'channel' => $canal, 'status' => MessageRelay::STATUS_NON_RELAYE] + $base);
            }

            return;
        }
        if ($etat === JointsParLePont::EN_ATTENTE) {
            MessageRelay::query()->create($base + ['status' => MessageRelay::STATUS_EN_ATTENTE_ACCORD]);

            return;
        }
        if ($telephone === null) {
            return;
        }

        $langue = $destinataire->preferredLocale() ?? (string) config('app.locale');
        $nom = $message->sender->nameWithoutContact();
        $nomDAgence = $agence === null ? 'Takussan' : (string) (Agency::query()->whereKey($agence)->value('name') ?? 'Takussan');
        $texte = __('pont.relais', ['nom' => $nom, 'agence' => $nomDAgence, 'texte' => (string) $message->content], $langue);

        $envoi = $personnes->oppose($destinataire) ? null : $relais->envoyer($telephone, $agence, $texte, 'pont_nouveau_message', $langue, [$nom, $nomDAgence, mb_strimwidth((string) $message->content, 0, 500, '…')], apres: $this->apres);
        if ($envoi === null) {
            // Opposition, ou aucun canal : rien ne part, et la trace le dit sans numéro de plus.
            MessageRelay::query()->create($base + ['status' => MessageRelay::STATUS_NON_ENVOYE]);

            return;
        }
        $relais->tracer(MessageRelay::query()->create($base + ['status' => MessageRelay::STATUS_ECHEC]), $envoi['canal'], $envoi['resultat']);
    }

    /** Par où cette personne est jointe dans ce fil : le canal de son dernier relais, sinon le premier du repli. */
    private function canalDe(Message $message, User $destinataire, RelaisSortant $relais): ?string
    {
        $dernier = MessageRelay::query()->where('conversation_id', $message->conversation_id)->where('user_id', $destinataire->id)
            ->whereNotNull('channel')->orderByDesc('id')->value('channel');
        $premier = $relais->canaux()[0] ?? null;

        return $dernier ?? $premier?->nom();
    }
}
