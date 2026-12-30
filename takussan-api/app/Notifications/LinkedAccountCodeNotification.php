<?php

namespace App\Notifications;

use App\Notifications\Concerns\RetriesWithBackoff;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldBeEncrypted;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * P296.06 (TCK-3602) — le code qui remplace le mot de passe d'un compte qui n'en a pas de connu, avant de lier ou de
 * détacher Google ou Facebook. Sans lien cliquable, comme le code de suppression ({@see AccountDeletionStepUpCodeNotification}).
 */
class LinkedAccountCodeNotification extends Notification implements ShouldBeEncrypted, ShouldQueue
{
    use Queueable;
    use RetriesWithBackoff;

    /** TCK-747 (P11.04) — les e-mails du compte partent par la file urgente, hors de la requête. */
    public function viaQueues(): array
    {
        return ['mail' => 'notifications-urgent'];
    }

    public function __construct(
        public readonly string $code,
        public readonly int $expiresInMinutes,
    ) {}

    /** TCK-1352 (P142.05) — le code ne se livre pas périmé : aucun essai au-delà de sa durée de vie. */
    public function retryUntil(): \DateTimeInterface
    {
        return now()->addMinutes($this->expiresInMinutes);
    }

    /** @return array<int,string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->subject(__('notifications.linked_account_step_up.subject'))
            ->greeting(__('notifications.linked_account_step_up.greeting'))
            ->line(__('notifications.linked_account_step_up.intro'))
            ->line('**'.$this->code.'**')
            ->line(__('notifications.linked_account_step_up.expires', ['minutes' => $this->expiresInMinutes]))
            ->line(__('notifications.linked_account_step_up.ignore'))
            ->salutation(__('notifications.salutation'));
    }
}
