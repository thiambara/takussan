<?php

namespace App\Services\Pont;

use App\Jobs\RelayerMessageAuPont;
use App\Models\MessageRelay;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * TCK-2981 (ADR-0132 § 4) — les accusés d'un pilote appliqués aux relais du pont (`envoye` → `remis` → `lu`, ou
 * `echec`), par (canal, identifiant externe). Un statut ne recule jamais. Un `echec` TARDIF (après un envoi accepté)
 * d'un relais de message repart une fois par les canaux qui suivent dans l'ordre de repli — sauf opposition, que
 * {@see RelaisSortant} garde —, avec son propre relais. Une invitation `accepte` le reste (TCK-3097).
 *
 * Le vocabulaire d'un pilote est ramené ici (`sent`, `delivered`, `read`, `failed` ou leurs équivalents français) :
 * aucun canal n'y est nommé.
 */
final class AccusesDuPont
{
    private const STATUTS = [
        'sent' => MessageRelay::STATUS_ENVOYE, 'envoye' => MessageRelay::STATUS_ENVOYE,
        'delivered' => MessageRelay::STATUS_REMIS, 'remis' => MessageRelay::STATUS_REMIS,
        'read' => MessageRelay::STATUS_LU, 'lu' => MessageRelay::STATUS_LU,
        'failed' => MessageRelay::STATUS_ECHEC, 'echec' => MessageRelay::STATUS_ECHEC,
    ];

    private const RANG = [MessageRelay::STATUS_ENVOYE => 1, MessageRelay::STATUS_REMIS => 2, MessageRelay::STATUS_LU => 3];

    /**
     * @param  list<AccuseEntrant>  $accuses
     * @param  string|null  $fournisseur  TCK-3109 — le fournisseur derrière le canal (SMS) : son identifiant ne vaut que chez lui
     * @return int le nombre de relais mis à jour
     */
    public function appliquer(CanalDuPont $canal, array $accuses, ?string $fournisseur = null): int
    {
        $appliques = 0;
        foreach ($accuses as $accuse) {
            $statut = self::STATUTS[$accuse->statut] ?? null;
            if ($statut === null || $accuse->identifiant === '') {
                continue;
            }
            $appliques += DB::transaction(fn (): bool => $this->appliquerUn($canal, $accuse, $statut, $fournisseur)) ? 1 : 0;
        }

        return $appliques;
    }

    /**
     * Le relais se lit SOUS VERROU : l'accusé d'une invitation et la réponse à son bouton sont deux webhooks, qui
     * peuvent se croiser ; un statut lu avant l'accord et écrit après l'effacerait (TCK-3097).
     */
    private function appliquerUn(CanalDuPont $canal, AccuseEntrant $accuse, string $statut, ?string $fournisseur): bool
    {
        $relais = MessageRelay::query()->where('channel', $canal->nom())->where('provider_message_id', $accuse->identifiant)
            ->where('direction', MessageRelay::DIRECTION_OUT)
            ->when($fournisseur !== null, fn ($q) => $q->where('provider', $fournisseur))
            ->lockForUpdate()->first();
        if ($relais === null) {
            return false;
        }
        $quand = $accuse->horodatage === null ? now() : Carbon::createFromTimestamp($accuse->horodatage);
        if ($relais->status === MessageRelay::STATUS_ACCEPTE) {
            return $this->daterLInvitationAcceptee($relais, $statut, $quand);
        }
        if (! $this->avance($relais, $statut)) {
            return false;
        }
        $tardif = $statut === MessageRelay::STATUS_ECHEC && $relais->status === MessageRelay::STATUS_ENVOYE;
        $relais->forceFill(match ($statut) {
            MessageRelay::STATUS_REMIS => ['status' => $statut, 'delivered_at' => $quand],
            MessageRelay::STATUS_LU => ['status' => $statut, 'read_at' => $quand, 'delivered_at' => $relais->delivered_at ?? $quand],
            MessageRelay::STATUS_ECHEC => ['status' => $statut, 'failed_at' => $quand, 'failure_reason' => mb_substr((string) $accuse->motif, 0, 255)],
            default => ['status' => $statut, 'sent_at' => $relais->sent_at ?? $quand],
        })->save();

        if ($tardif && $relais->purpose === MessageRelay::PURPOSE_MESSAGE && $relais->message_id !== null && $relais->user_id !== null) {
            RelayerMessageAuPont::dispatch((int) $relais->message_id, (int) $relais->user_id, $canal->nom())->afterCommit();
        }

        return true;
    }

    /**
     * TCK-3097 (ADR-0132 § 4) — `accepte` est l'accord de la personne, pas un état d'envoi : aucun accusé ne le
     * remplace. Seules les dates de remise et de lecture s'écrivent, sans toucher `updated_at`, qui date l'accord
     * ({@see JointsParLePont} y compare le dernier message de la personne).
     */
    private function daterLInvitationAcceptee(MessageRelay $invitation, string $statut, Carbon $quand): bool
    {
        $dates = match ($statut) {
            MessageRelay::STATUS_REMIS => ['delivered_at' => $invitation->delivered_at ?? $quand],
            MessageRelay::STATUS_LU => ['delivered_at' => $invitation->delivered_at ?? $quand, 'read_at' => $invitation->read_at ?? $quand],
            default => [],
        };
        $invitation->forceFill($dates);
        if (! $invitation->isDirty()) {
            return false;
        }
        MessageRelay::withoutTimestamps(fn () => $invitation->save());

        return true;
    }

    private function avance(MessageRelay $relais, string $statut): bool
    {
        if ($relais->status === MessageRelay::STATUS_ECHEC || $relais->status === $statut) {
            return false;
        }
        if ($statut === MessageRelay::STATUS_ECHEC) {
            // Un échec après la remise ou la lecture ne défait pas ce qui est arrivé.
            return ! in_array($relais->status, [MessageRelay::STATUS_REMIS, MessageRelay::STATUS_LU], true);
        }

        return (self::RANG[$statut] ?? 0) > (self::RANG[$relais->status] ?? 0);
    }
}
