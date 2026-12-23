<?php

namespace App\Services\Pont;

use App\Jobs\EmettreLesLiensALaJonction;
use App\Jobs\RelayerMessageAuPont;
use App\Models\Conversation;
use App\Models\Customer;
use App\Models\Enums\UserStatus;
use App\Models\MessageRelay;
use App\Models\User;
use App\Services\Auth\PhoneVerificationService;
use App\Services\Messaging\SallesDuFil;
use App\Services\Messaging\SystemMessageFactory;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * TCK-2981 (ADR-0132 § 3) — l'accord, lu par {@see PontEntrant} : la réponse au bouton « Accepter » d'une
 * invitation, venue DU NUMÉRO INVITÉ et sur le canal de l'invitation, pose l'accord (`pont_invitation`, le compte
 * invité), marque acceptées l'invitation et les autres encore sans réponse de ce compte à ce numéro (TCK-3101), écrit
 * l'avis `pont.accord` (équipe seule) dans chacun de leurs fils et vide la file d'attente d'accord de ce destinataire,
 * dans l'ordre.
 *
 * Une charge utile qui ne désigne pas une invitation de ce numéro sur ce canal n'est pas un accord (elle suit le
 * chemin d'un message).
 */
final class AccordDuPont
{
    public const PREFIXE = 'pont-invitation:';

    public function __construct(
        private readonly SystemMessageFactory $avis,
        // TCK-2981 — la fiche sans compte.
        private readonly PhoneVerificationService $verification,
        private readonly SallesDuFil $salles,
    ) {}

    public static function charge(MessageRelay $invitation): string
    {
        return self::PREFIXE.$invitation->id;
    }

    /**
     * `null` : le message ne répond pas à une invitation. Sinon il est lu ici, l'accord posé ou écarté, et ce tableau est
     * ce que sa trace rattache (le compte invité).
     *
     * @return array{user_id?: int}|null
     */
    public function lire(CanalDuPont $canal, MessageEntrant $message): ?array
    {
        $charge = (string) $message->reponseBouton;
        if (! str_starts_with($charge, self::PREFIXE) || ! ctype_digit(substr($charge, strlen(self::PREFIXE)))) {
            return null;
        }
        $invitation = MessageRelay::query()
            ->whereKey((int) substr($charge, strlen(self::PREFIXE)))
            ->where('purpose', MessageRelay::PURPOSE_INVITATION)
            ->where('direction', MessageRelay::DIRECTION_OUT)
            ->where('channel', $canal->nom())
            ->where('phone', $message->telephone)
            // TCK-2981 — l'invitation d'un compte, ou celle de la fiche sans compte d'un bail.
            ->where(fn ($q) => $q->whereNotNull('user_id')->orWhereNotNull('customer_id'))
            ->first();
        if ($invitation === null) {
            return null;
        }
        if ($canal->accord($message->telephone) === EtatDAccord::Oppose) {
            // STOP vaut jusqu'à START : le bouton d'une vieille invitation ne le lève pas.
            return array_filter(['user_id' => $invitation->user_id]);
        }

        // TCK-2981 (ADR-0132 § 2) — la fiche sans compte : SEULE cette réponse crée son compte.
        if ($invitation->user_id === null && ! $this->compteDeLaFiche($canal, $invitation, $message->telephone)) {
            return [];
        }
        $liens = ['user_id' => (int) $invitation->user_id];
        $personne = User::query()->find($invitation->user_id);
        if ($personne === null || PersonneDuPont::coupee($personne)) {
            // TCK-3173 — un compte bloqué n'accepte rien ; rétabli, le bouton sert encore.
            return $liens;
        }

        $canal->accorder($message->telephone, 'pont_invitation', (int) $invitation->user_id);
        $fils = [];
        foreach ([$invitation, ...$this->autresInvitationsEnAttente($invitation)] as $acceptee) {
            if ($acceptee->status !== MessageRelay::STATUS_ACCEPTE) {
                $acceptee->forceFill(['status' => MessageRelay::STATUS_ACCEPTE])->save();
                $fils[] = $acceptee->conversation_id;
            }
        }
        foreach (Conversation::query()->whereKey(array_unique(array_filter($fils)))->orderBy('id')->get() as $fil) {
            $this->avis->avisDuPont($fil, SystemMessageFactory::AVIS_PONT_ACCORD, ['user_id' => (int) $invitation->user_id, 'channel' => $canal->nom()]);
            // TCK-2982 (ADR-0132 § 5) — les gestes que ce fil attend encore d'elle émettent leur lien.
            EmettreLesLiensALaJonction::dispatch((int) $fil->id, (int) $invitation->user_id)->afterCommit();
        }
        $this->viderLAttente((int) $invitation->user_id);

        return $liens;
    }

    /**
     * TCK-3101 (ADR-0132 § 3) — l'accord vaut pour le NUMÉRO, pas pour un fil : les invitations encore sans réponse de
     * ce compte, à ce numéro et sur ce canal, sont acceptées avec celle que la personne a touchée.
     *
     * @return Collection<int, MessageRelay>
     */
    private function autresInvitationsEnAttente(MessageRelay $touchee): Collection
    {
        return MessageRelay::query()
            ->whereKeyNot($touchee->id)
            ->where('purpose', MessageRelay::PURPOSE_INVITATION)
            ->where('direction', MessageRelay::DIRECTION_OUT)
            ->where('user_id', $touchee->user_id)
            ->where('phone', $touchee->phone)
            ->where('channel', $touchee->channel)
            ->whereIn('status', [MessageRelay::STATUS_ENVOYE, MessageRelay::STATUS_REMIS, MessageRelay::STATUS_LU])
            ->orderBy('id')
            ->get();
    }

    /**
     * TCK-2981 (ADR-0132 § 2, décision du porteur du 2026-11-19) — la réponse au bouton de l'invitation envoyée à la
     * fiche, venue du numéro de la fiche : un compte sans mot de passe (`password_set_at` nul) au numéro de la fiche,
     * tenu pour vérifié par ce message, rattaché à la fiche, membre de la salle. Un numéro déjà porté par un compte
     * (principal ou second, vérifié ou non) bloque : rien n'est créé, l'accord n'est pas posé, avis au personnel,
     * AUCUNE fusion. Vrai si l'invitation porte désormais un compte.
     */
    private function compteDeLaFiche(CanalDuPont $canal, MessageRelay $invitation, string $telephone): bool
    {
        $fiche = Customer::query()->find($invitation->customer_id);
        $fil = $invitation->conversation_id === null ? null : Conversation::query()->find($invitation->conversation_id);
        if ($fiche === null || $fil === null || InvitationsDuPont::normaliser((string) $fiche->phone) !== $telephone) {
            return false;
        }
        if ($fiche->user_id === null) {
            if (InvitationsDuPont::numeroPorteParUnCompte($telephone)) {
                $this->avis->avisDuPont($fil, SystemMessageFactory::AVIS_PONT_NUMERO_DEJA_A_UN_COMPTE, ['channel' => $canal->nom()]);

                return false;
            }
            $compte = new User;
            $compte->forceFill([
                'first_name' => (string) ($fiche->first_name ?? ''),
                'last_name' => (string) ($fiche->last_name ?? ''),
                'email' => null,
                // Aucun mot de passe connu (TCK-272) : `password_set_at` reste nul.
                'password' => Hash::make(Str::random(40)),
                'status' => UserStatus::Active,
                'preferred_language' => config('app.locale'),
            ])->save();
            // Le seul écrivain de `phone_verified_at` : ce message vient de ce numéro.
            $this->verification->markVerified($compte, $telephone);
            $fiche->forceFill(['user_id' => $compte->id])->save();
        }
        $invitation->forceFill(['user_id' => (int) $fiche->user_id])->save();
        if (SallesDuFil::estUneSalle($fil)) {
            $this->salles->synchroniser($fil);
        }

        return true;
    }

    /** Les messages écrits avant l'accord partent, dans l'ordre (chacun repasse par la garde du job). */
    public function viderLAttente(int $userId): void
    {
        MessageRelay::query()
            ->where('user_id', $userId)
            ->where('direction', MessageRelay::DIRECTION_OUT)
            ->where('status', MessageRelay::STATUS_EN_ATTENTE_ACCORD)
            ->orderBy('id')
            ->get()
            ->each(function (MessageRelay $attente): void {
                $attente->forceFill(['status' => MessageRelay::STATUS_REPRIS])->save();
                RelayerMessageAuPont::dispatch((int) $attente->message_id, (int) $attente->user_id)->afterCommit();
            });
    }
}
