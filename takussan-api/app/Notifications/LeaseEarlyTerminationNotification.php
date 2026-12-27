<?php

namespace App\Notifications;

use App\Models\Enums\Currency;
use App\Models\Enums\LeaseType;
use App\Models\Invoice;
use App\Models\Lease;
use App\Notifications\Concerns\RetriesWithBackoff;
use App\Services\Formatting\CurrencyFormatter;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Notifications\PreferenceResolver;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * TCK-090 — Single notification class for all three early-termination
 * transitions (`requested`, `cancelled`, `confirmed`). One class keeps the
 * translation keys grouped and avoids three near-duplicate `via/toMail/
 * toArray` triplets. Channels for each transition are filtered through
 * `PreferenceResolver` against the same `lease_early_termination` event
 * type — the user toggles the topic, not the transition.
 */
class LeaseEarlyTerminationNotification extends Notification implements ShouldQueue
{
    use Queueable;
    use RetriesWithBackoff;

    public const EVENT_TYPE = 'lease_early_termination';

    public const TRANSITION_REQUESTED = 'requested';

    public const TRANSITION_CANCELLED = 'cancelled';

    public const TRANSITION_CONFIRMED = 'confirmed';

    public function __construct(
        public Lease $lease,
        public string $transition,
        public ?Invoice $invoice = null,
        // TCK-3902 — la partie qui a fait le geste ; `null` sur un avis mis en file avant.
        public ?string $partie = null,
    ) {}

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        $resolver = app(PreferenceResolver::class);
        $channels = [];

        if ($resolver->shouldSend($notifiable, self::EVENT_TYPE, PreferenceResolver::CHANNEL_INAPP)) {
            $channels[] = 'database';
        }
        if ($resolver->shouldSend($notifiable, self::EVENT_TYPE, PreferenceResolver::CHANNEL_EMAIL)) {
            $channels[] = 'mail';
        }

        return $channels;
    }

    public function toMail(object $notifiable): MailMessage
    {
        $reference = $this->lease->reference_number ?? '#'.$this->lease->id;
        // TCK-2325 (P128.03) — la date par le formateur du rendu par code (`LL`).
        $effective = app(NotificationRenderer::class)->formatDate($this->lease->early_termination_effective_date, app()->getLocale());
        $penalty = $this->lease->early_termination_penalty_amount !== null
            ? (float) $this->lease->early_termination_penalty_amount
            : null;

        $subjectKey = $this->key('subject');

        $message = (new MailMessage)
            ->subject(__($subjectKey, ['reference' => $reference]))
            ->greeting(__('notifications.lease_early_termination.greeting'))
            ->line($this->intro($reference, $effective));

        if ($this->transition === self::TRANSITION_REQUESTED && $penalty !== null && $penalty > 0) {
            $message->line(__('notifications.lease_early_termination.penalty_line', [
                'amount' => app(CurrencyFormatter::class)->format((float) $penalty, $this->lease->currency ?? Currency::XOF, app()->getLocale()),
            ]));
        }

        return $message->salutation(__('notifications.salutation'));
    }

    /**
     * TCK-3902 (P334.01) — l'annulation dit qui l'a faite : l'autre partie l'apprend par cet avis.
     * P374.04 (TCK-4074) — la demande aussi.
     */
    private function intro(string $reference, ?string $effective): string
    {
        $partie = $this->partie ?? null;

        return $this->transition !== self::TRANSITION_CONFIRMED && $partie !== null
            ? __($this->key('intro_by'), ['reference' => $reference, 'date' => $effective, 'author' => __($this->key("author.{$partie}"))])
            : __($this->key('intro'), ['reference' => $reference, 'date' => $effective]);
    }

    /** TCK-3780 (P326.06) — a sale is « cancelled », never « terminated »: its own texts. */
    private function key(string $part): string
    {
        $group = $this->lease->type === LeaseType::Sale ? 'sale_cancellation' : 'lease_early_termination';

        return "notifications.{$group}.{$this->transition}.{$part}";
    }

    /**
     * @return array<string,mixed>
     */
    public function toArray(object $notifiable): array
    {
        return [
            'lease_id' => $this->lease->id,
            'reference_number' => $this->lease->reference_number,
            'transition' => $this->transition,
            'effective_date' => optional($this->lease->early_termination_effective_date)->toDateString(),
            'penalty_amount' => $this->lease->early_termination_penalty_amount !== null
                ? (float) $this->lease->early_termination_penalty_amount
                : null,
            'invoice_id' => $this->invoice?->id ?? $this->lease->early_termination_invoice_id,
            'reason' => $this->lease->early_termination_reason,
            'title' => __($this->key('subject'), [
                'reference' => $this->lease->reference_number ?? '#'.$this->lease->id,
            ]),
            ...($this->transition !== self::TRANSITION_CONFIRMED
                ? ['body' => $this->intro(
                    $this->lease->reference_number ?? '#'.$this->lease->id,
                    app(NotificationRenderer::class)->formatDate($this->lease->early_termination_effective_date, app()->getLocale()),
                )]
                : []),
        ];
    }
}
