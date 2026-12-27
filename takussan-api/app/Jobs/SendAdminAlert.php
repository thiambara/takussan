<?php

namespace App\Jobs;

use App\Exceptions\AlertDeliveryFailed;
use App\Models\AlertDelivery;
use App\Models\AlertRule;
use App\Notifications\Admin\DiscordWebhookAlert;
use App\Notifications\Admin\EmailAlert;
use App\Notifications\Admin\SlackWebhookAlert;
use App\Services\Admin\DestinatairesPartis;
use App\Support\AppKeyHmac;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Http\Client\ConnectionException;
use Illuminate\Http\Client\RequestException;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Symfony\Component\Mailer\Exception\TransportExceptionInterface;
use Throwable;

/**
 * Livre une alerte d'UNE règle.
 *
 * TCK-3034 (ADR-0142 § 7) — avec un déclenchement (`$triggerId`), le job livre ses LIGNES d'envoi
 * (`alert_deliveries`) de cette règle, une à une : chacune écrit son résultat, une ligne `sent` ne repart jamais à
 * la tentative suivante, et le job ne lève (pour être relancé) qu'après les avoir toutes tentées. Auparavant, le
 * premier canal en échec levait, et le nouvel essai renvoyait les canaux déjà partis.
 *
 * Sans déclenchement — « Tester » (`AlertRuleService::test`), ou un journal qui n'a pas pu s'écrire — les
 * destinataires sont calculés depuis la règle, sans rien écrire.
 */
class SendAdminAlert implements ShouldQueue
{
    use Queueable;

    public int $tries = 3;

    public function backoff(): array
    {
        return [10, 60, 180];
    }

    public function __construct(
        public readonly int $ruleId,
        public readonly array $alert,
        public readonly bool $test = false,
        public readonly ?int $triggerId = null,
    ) {}

    public function handle(): void
    {
        $rule = AlertRule::find($this->ruleId);
        if (! $rule) {
            return;
        }

        $this->triggerId === null ? $this->deliverWithoutJournal($rule) : $this->deliverLines($rule);
    }

    /**
     * Les destinataires d'une règle, un par (canal, adresse) — le point unique qui sert la création des lignes
     * d'envoi et leur livraison.
     *
     * Un e-mail par adresse ; `webhooks` est une liste d'URL sans fournisseur, et Slack et Discord n'acceptent pas
     * le même corps : chaque URL reçoit une fois celui que son hôte accepte (TCK-3018).
     *
     * @return list<array{channel: string, address: string, label: string, hash: string}>
     */
    public static function targets(AlertRule $rule): array
    {
        $recipients = $rule->recipients_json ?? [];
        $channels = $rule->channels_json ?? [];
        $targets = [];

        if (in_array('email', $channels, true)) {
            // P387.01 — l'opérateur retiré ou le compte bloqué ne reçoit plus rien.
            $partis = DestinatairesPartis::parmi($recipients['emails'] ?? []);
            foreach ($recipients['emails'] ?? [] as $email) {
                if (is_string($email) && $email !== '' && ! in_array($email, $partis, true)) {
                    $targets[] = self::target('email', $email, $email);
                }
            }
        }

        $webhookChannels = array_values(array_intersect(['slack', 'discord'], $channels));
        if ($webhookChannels !== []) {
            foreach ($recipients['webhooks'] ?? [] as $url) {
                if (! is_string($url) || $url === '') {
                    continue;
                }
                $channel = self::channelForUrl($url, $webhookChannels);
                if ($channel !== null) {
                    $targets[] = self::target($channel, $url, self::hostOf($url));
                }
            }
        }

        // Une même adresse écrite deux fois dans la règle ne part qu'une fois.
        return array_values(collect($targets)->unique(fn (array $t): string => $t['channel'].'|'.$t['hash'])->all());
    }

    /** L'hôte seul d'un webhook : l'URL porte le secret du canal Slack ou Discord. */
    public static function hostOf(string $url): string
    {
        return strtolower((string) parse_url($url, PHP_URL_HOST)) ?: 'webhook';
    }

    /** @return array{channel: string, address: string, label: string, hash: string} */
    private static function target(string $channel, string $address, string $label): array
    {
        return ['channel' => $channel, 'address' => $address, 'label' => $label, 'hash' => AppKeyHmac::of($address)];
    }

    private function deliverWithoutJournal(AlertRule $rule): void
    {
        $targets = self::targets($rule);
        // P387.02 — personne à prévenir : rien n'est parti, rien ne se date.
        if ($targets === []) {
            return;
        }
        $failed = 0;
        foreach ($targets as $target) {
            try {
                $this->send($target['channel'], $target['address']);
            } catch (Throwable $e) {
                $failed++;
                $this->logFailure($rule, $target['channel'], $target['label'], $e);
            }
        }

        if ($failed > 0) {
            throw new AlertDeliveryFailed($rule->id, $failed);
        }

        // Le succès ne se date qu'une fois chaque destinataire livré.
        $rule->forceFill(['last_triggered_at' => now()])->save();
    }

    private function deliverLines(AlertRule $rule): void
    {
        $lines = AlertDelivery::query()
            ->where('alert_trigger_id', $this->triggerId)
            ->where('alert_rule_id', $rule->id)
            ->whereIn('status', [AlertDelivery::STATUS_PENDING, AlertDelivery::STATUS_FAILED])
            ->orderBy('id')
            ->get();
        if ($lines->isEmpty()) {
            return;
        }

        $targets = collect(self::targets($rule))->keyBy(fn (array $t): string => $t['channel'].'|'.$t['hash']);
        $retryable = 0;
        foreach ($lines as $line) {
            $line->attempts++;
            $target = $targets->get($line->channel.'|'.$line->recipient_hash);
            if ($target === null) {
                // Retiré de la règle depuis : rien à relancer.
                $line->forceFill(['status' => AlertDelivery::STATUS_FAILED, 'error_code' => 'recipient_removed'])->save();

                continue;
            }

            try {
                $this->send($line->channel, $target['address']);
                $line->forceFill(['status' => AlertDelivery::STATUS_SENT, 'error_code' => null, 'sent_at' => now()])->save();
            } catch (Throwable $e) {
                $retryable++;
                $line->forceFill(['status' => AlertDelivery::STATUS_FAILED, 'error_code' => self::errorCode($e)])->save();
                $this->logFailure($rule, $line->channel, $line->recipient_label, $e);
            }
        }

        if ($retryable > 0) {
            throw new AlertDeliveryFailed($rule->id, $retryable);
        }

        $allSent = ! AlertDelivery::query()
            ->where('alert_trigger_id', $this->triggerId)
            ->where('alert_rule_id', $rule->id)
            ->where('status', '!=', AlertDelivery::STATUS_SENT)
            ->exists();
        if ($allSent) {
            $rule->forceFill(['last_triggered_at' => now()])->save();
        }
    }

    private function send(string $channel, string $address): void
    {
        if ($channel === 'email') {
            $payload = EmailAlert::payload($this->alert);
            $body = trim(($payload['body'] ?? '')."\n\n".($payload['audit_url'] ?? ''));

            Mail::raw($body, function ($message) use ($address, $payload): void {
                $message->to($address)->subject($payload['subject'] ?? 'Alerte administrateur');
            });

            return;
        }

        $body = $channel === 'slack'
            ? SlackWebhookAlert::payload($this->alert)
            : DiscordWebhookAlert::payload($this->alert);

        Http::asJson()->connectTimeout(5)->timeout(10)->post($address, $body)->throw();
    }

    /** Un code court et sûr : jamais le message ni le corps de la réponse (ils recopient l'URL ou l'adresse). */
    public static function errorCode(Throwable $e): string
    {
        return match (true) {
            $e instanceof RequestException => 'http_'.$e->response->status(),
            $e instanceof ConnectionException => str_contains(strtolower($e->getMessage()), 'timed out') || str_contains($e->getMessage(), 'cURL error 28')
                ? 'timeout'
                : 'connection_failed',
            $e instanceof TransportExceptionInterface => 'smtp_refused',
            default => 'delivery_error',
        };
    }

    private function logFailure(AlertRule $rule, string $channel, string $label, Throwable $e): void
    {
        Log::warning('[SendAdminAlert] Alert delivery failed', [
            'alert_rule_id' => $rule->id,
            'alert_trigger_id' => $this->triggerId,
            'channel' => $channel,
            'recipient' => $label,
            'error_code' => self::errorCode($e),
        ] + SafeExceptionContext::of($e));
    }

    /**
     * Resolve which payload format a webhook URL should receive. Prefer the
     * provider implied by the host; for a custom/unknown host fall back to the
     * sole enabled webhook channel (when both are enabled an unrecognised host
     * is skipped rather than guessed wrong and delivered the wrong shape).
     *
     * @param  array<int,string>  $enabledChannels
     */
    private static function channelForUrl(string $url, array $enabledChannels): ?string
    {
        $host = strtolower((string) parse_url($url, PHP_URL_HOST));

        $detected = match (true) {
            str_contains($host, 'slack.com') => 'slack',
            str_contains($host, 'discord.com'), str_contains($host, 'discordapp.com') => 'discord',
            default => null,
        };

        if ($detected !== null) {
            return in_array($detected, $enabledChannels, true) ? $detected : null;
        }

        return count($enabledChannels) === 1 ? $enabledChannels[0] : null;
    }

    public function failed(): void
    {
        AlertRule::query()->whereKey($this->ruleId)->increment('failure_count');
    }
}
