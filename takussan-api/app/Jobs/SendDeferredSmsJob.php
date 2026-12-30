<?php

namespace App\Jobs;

use App\Services\Notifications\Sms\DeferredSmsGuard;
use App\Services\Notifications\Sms\SmsRouterDriver;
use App\Services\Notifications\Sms\SmsTimeBudget;
use App\Services\Pont\Canaux\SuiviDesSms;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

/**
 * TCK-102 — Re-dispatch a non-critical SMS once the ARTP quiet-hours
 * window has ended (delay computed by the router via QuietHoursGuard).
 * The job re-enters the router which goes back through the fallback
 * chain — quiet hours has lifted by the time the job runs so the
 * router will proceed normally.
 *
 * TCK-678 (piste P11.03) — chiffré (`ShouldBeEncrypted`) : le texte est déjà rendu et porte les
 * liens de paiement, de quittance ou d'invitation, qui attendent la fin de la nuit dans la table
 * `jobs`. Même règle que `CodedNotification` (TCK-602) ; `JobSmsChiffreTest` l'exige de tout job
 * portant un texte de SMS.
 */
class SendDeferredSmsJob implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;

    /**
     * TCK-842 (P27.04) — le job n'est pas tué en cours de chaîne SMS : budget de la chaîne
     * ({@see SmsTimeBudget}), plus une marge ; sous le `retry_after` des files (90 s).
     */
    public $timeout = SmsTimeBudget::CHAIN_SECONDS + 20;

    /**
     * @param  list<string>  $to
     * @param  array<string,mixed>  $context
     */
    public function __construct(
        public readonly array $to,
        public readonly string $message,
        public readonly array $context,
    ) {}

    public function handle(SmsRouterDriver $router, DeferredSmsGuard $guard, SuiviDesSms $pont): void
    {
        // TCK-1346 (P132.04) — l'objet du lien a pu changer pendant la nuit (invitation révoquée
        // ou relancée, lien de paiement régénéré) : le message n'a plus rien à proposer.
        $deferred = $this->context[DeferredSmsGuard::CONTEXT_KEY] ?? null;
        if (is_array($deferred) && ! $guard->stillValid($deferred)) {
            Log::info('[sms.deferred] envoi abandonné — le lien du message ne sert plus', [
                'type' => $deferred['type'] ?? null,
                'id' => $deferred['id'] ?? null,
                'recipients' => count($this->to),
                'notification_id' => $this->context['notification_id'] ?? null,
            ]);

            return;
        }

        // TCK-3169 (P263.03) — le compte a pu être bloqué ou supprimé pendant la nuit.
        if (! $guard->accountStillReachable($this->context)) {
            Log::info('[sms.deferred] envoi abandonné — compte non joignable', [
                'user_id' => $this->context[DeferredSmsGuard::ACCOUNT_KEY],
                'notification_id' => $this->context['notification_id'] ?? null,
            ]);

            return;
        }

        // TCK-3109 (P253.09) — un SMS du pont : l'opposition se relit au départ, et le relais prend son sort réel.
        $reference = $this->referenceDuPont();
        if ($reference !== null && ! $pont->peutPartir($reference)) {
            return;
        }

        $resultats = $router->send($this->to, $this->message, [
            ...$this->context,
            'bypass_quiet_hours' => true,
        ]);

        if ($reference !== null) {
            $pont->noterLeDepart($reference, array_values($resultats)[0] ?? null);
        }
    }

    public function failed(?\Throwable $e): void
    {
        $reference = $this->referenceDuPont();
        if ($reference !== null) {
            app(SuiviDesSms::class)->abandonner($reference);
        }
    }

    private function referenceDuPont(): ?string
    {
        $reference = $this->context[SuiviDesSms::CLE] ?? null;

        return is_string($reference) ? $reference : null;
    }
}
