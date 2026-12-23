<?php

namespace App\Services\Pont\Canaux;

use App\Jobs\SendDeferredSmsJob;
use App\Models\MessageRelay;
use App\Services\Notifications\Sms\DeliveryAttemptUpdater;
use App\Services\Notifications\Sms\SmsResult;
use App\Services\Pont\AccuseEntrant;
use App\Services\Pont\AccusesDuPont;
use App\Services\Pont\PersonneDuPont;
use App\Services\Pont\RelaisSortant;
use App\Services\Pont\ResultatDEnvoi;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;

/**
 * TCK-3109 (ADR-0132 § 4, P253.09) — ce qu'il advient d'un relais SMS après l'envoi : ses accusés
 * ({@see DeliveryAttemptUpdater}, l'écrivain commun des accusés poussés, tirés et rejoués) et, retenu par les heures
 * calmes, son départ ({@see SendDeferredSmsJob}).
 *
 * Un SMS programmé n'a pas d'identifiant chez un fournisseur : son relais porte à la place une RÉFÉRENCE
 * (`differe:<uuid>`), que le contexte du SMS emmène dans le job et que l'envoi réel remplace.
 */
final class SuiviDesSms
{
    /** La clé de la référence dans le contexte du SMS. Un SMS sans elle ne vient pas du pont. */
    public const CLE = 'pont_relais';

    public function __construct(
        private readonly AccusesDuPont $accuses,
        private readonly RelaisSortant $relais,
        private readonly Sms $canal,
        private readonly PersonneDuPont $personnes,
    ) {}

    public static function reference(): string
    {
        return 'differe:'.Str::uuid()->toString();
    }

    public function accuse(string $fournisseur, string $identifiant, string $statut, ?string $motif, ?\DateTimeInterface $remisLe): void
    {
        $this->accuses->appliquer($this->canal, [new AccuseEntrant($identifiant, $statut, $remisLe?->getTimestamp(), $motif)], $fournisseur);
    }

    /**
     * Avant le départ différé : l'opposition est relue, rien ne part vers un numéro opposé ni un compte bloqué (TCK-3173). Sans relais programmé sous
     * cette référence (SMS déjà parti et job rejoué, message supprimé dans la nuit), rien ne part non plus.
     */
    public function peutPartir(string $reference): bool
    {
        $programme = $this->programme($reference);
        if ($programme === null) {
            Log::info('[pont.sms] départ différé abandonné — plus de relais programmé');

            return false;
        }
        $personne = $programme->user;
        // TCK-3183 — sans numéro : le compte a été effacé entre-temps.
        if ($programme->phone === null || $this->relais->oppose($programme->phone) || ($personne !== null && (PersonneDuPont::coupee($personne) || $this->personnes->oppose($personne)))) {
            $programme->forceFill(['status' => MessageRelay::STATUS_NON_ENVOYE, 'provider_message_id' => null])->save();

            return false;
        }

        return true;
    }

    /** Le départ réel : l'identifiant, le fournisseur et l'heure, ou l'échec. */
    public function noterLeDepart(string $reference, ?SmsResult $resultat): void
    {
        $programme = $this->programme($reference);
        if ($programme !== null) {
            $this->relais->tracer($programme, $this->canal, Sms::resultat($resultat));
        }
    }

    /** Le job est mort sans rendre de résultat : on ne sait pas si le SMS est parti, le relais ne reste pas programmé. */
    public function abandonner(string $reference): void
    {
        $programme = $this->programme($reference);
        if ($programme !== null) {
            $this->relais->tracer($programme, $this->canal, new ResultatDEnvoi(ResultatDEnvoi::ECHEC, forme: 'sms', ambigu: true, motif: 'sms_deferred_job_failed'));
        }
    }

    private function programme(string $reference): ?MessageRelay
    {
        return MessageRelay::query()
            ->where('channel', Sms::NOM)
            ->where('provider_message_id', $reference)
            ->where('status', MessageRelay::STATUS_PROGRAMME)
            ->first();
    }
}
