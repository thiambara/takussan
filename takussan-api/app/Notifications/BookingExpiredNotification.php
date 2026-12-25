<?php

namespace App\Notifications;

use App\Models\Booking;
use App\Models\Enums\AgencyStatus;
use App\Notifications\Concerns\RetriesWithBackoff;
use App\Services\Notifications\PreferenceResolver;
use App\Support\MarkdownText;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * Fired when a booking request expires automatically or manually.
 * For tenants: in-app + email channels.
 * For agents: in-app only.
 *
 * TCK-1193 (P75.02) — l'expiration n'a pas d'interrupteur propre : celle du client suit
 * « changement de statut de réservation » (`booking_status_changed`), celle de l'agent « demande
 * de réservation » (`booking_request`). Les deux constantes `booking_expired*` d'avant n'étaient
 * dans aucune liste de `PreferenceResolver::EVENTS` : l'e-mail partait quoi qu'on ait coupé.
 */
class BookingExpiredNotification extends Notification implements ShouldQueue
{
    use Queueable;
    use RetriesWithBackoff;

    /**
     * TCK-3605 (P295.04) — l'agence ne pouvait pas répondre. Lu à l'expiration, pas à l'envoi : l'avis part en file, et la
     * suspension peut être levée entre-temps. Une propriété à défaut, pour les avis déjà en file au déploiement.
     */
    public bool $agenceSuspendue = false;

    public function __construct(
        public Booking $booking,
        public string $recipientType = 'tenant' // 'tenant' or 'agent'
    ) {
        $this->agenceSuspendue = $recipientType === 'tenant' && $booking->agency?->status === AgencyStatus::Suspended;
    }

    public const EVENT_TYPE_TENANT = 'booking_status_changed';

    public const EVENT_TYPE_AGENT = 'booking_request';

    /**
     * @return list<string>
     */
    public function via(object $notifiable): array
    {
        $resolver = app(PreferenceResolver::class);
        $channels = [];

        $eventType = $this->recipientType === 'agent'
            ? self::EVENT_TYPE_AGENT
            : self::EVENT_TYPE_TENANT;

        // Always add database (in-app) for both tenant and agent
        if ($resolver->shouldSend($notifiable, $eventType, PreferenceResolver::CHANNEL_INAPP)) {
            $channels[] = 'database';
        }

        // Email only for tenants, not agents
        if ($this->recipientType === 'tenant') {
            if ($resolver->shouldSend($notifiable, $eventType, PreferenceResolver::CHANNEL_EMAIL)) {
                $channels[] = 'mail';
            }
        }

        return $channels;
    }

    public function toMail(object $notifiable): MailMessage
    {
        $reference = $this->booking->reference_number ?? (string) $this->booking->id;
        $propertyTitle = $this->booking->property?->title ?? __('notifications.booking_expired.unknown_property');

        $mail = (new MailMessage)
            ->subject(__('notifications.booking_expired.subject', ['reference' => $reference]))
            ->greeting(__('notifications.booking_expired.greeting'))
            ->line(__('notifications.booking_expired.intro', [
                'reference' => $reference,
                'property' => MarkdownText::escape($propertyTitle),
            ]))
            ->line(__('notifications.booking_expired.'.($this->agenceSuspendue ? 'agency_suspended_reason' : 'expired_reason')));

        // Le bien n'est plus sur le site : ne pas inviter à refaire la même demande.
        if (! $this->agenceSuspendue) {
            $mail->line(__('notifications.booking_expired.next_steps'));
        }

        return $mail->salutation(__('notifications.salutation'));
    }

    /**
     * @return array<string,mixed>
     */
    public function toArray(object $notifiable): array
    {
        $reference = $this->booking->reference_number ?? (string) $this->booking->id;
        $propertyTitle = $this->booking->property?->title ?? __('notifications.booking_expired.unknown_property');

        return [
            'booking_id' => $this->booking->id,
            'reference' => $this->booking->reference_number,
            'property_title' => $propertyTitle,
            'expired_at' => $this->booking->expired_at?->toIso8601String(),
            'expiry_reason' => $this->booking->expiry_reason,
            'recipient_type' => $this->recipientType,
            'title' => __('notifications.booking_expired.subject', ['reference' => $reference]),
            // TCK-1195 (P75.03) — `body`, et non `message` : c'est la clé qu'AppDatabaseChannel range
            // dans la colonne que la cloche lit.
            'body' => __('notifications.booking_expired.intro', [
                'reference' => $reference,
                'property' => $propertyTitle,
            ]).($this->agenceSuspendue ? ' '.__('notifications.booking_expired.agency_suspended_reason') : ''),
        ];
    }
}
