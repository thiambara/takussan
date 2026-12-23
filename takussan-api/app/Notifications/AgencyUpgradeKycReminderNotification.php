<?php

namespace App\Notifications;

use App\Models\AgencyUpgradeRequest;
use App\Models\Enums\NotificationType;
use App\Notifications\Channels\AppDatabaseChannel;
use App\Notifications\Concerns\RetriesWithBackoff;
use App\Support\LienFront;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * TCK-3080 (audit 09, chantier F) — « Relancer pour le KYC » : le demandeur d'un passage en agence professionnelle
 * est invité à compléter son dossier KYC, sans quoi la demande ne peut pas être approuvée (TCK-1003). Le lien mène
 * à son espace KYC.
 */
class AgencyUpgradeKycReminderNotification extends Notification implements ShouldQueue
{
    use Queueable;
    use RetriesWithBackoff;

    public function __construct(public readonly AgencyUpgradeRequest $upgradeRequest) {}

    /** @return array<int,string> */
    public function via(object $notifiable): array
    {
        return ['database', 'mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        return (new MailMessage)
            ->greeting(__('notifications.greeting'))
            ->subject(__('agency_upgrade.notifications.kyc_reminder.subject'))
            ->line(__('agency_upgrade.notifications.kyc_reminder.body'))
            ->action(__('agency_upgrade.notifications.kyc_reminder.action'), $this->kycUrl())
            ->salutation(__('notifications.salutation'));
    }

    /**
     * Le feed in-app exige un `type` et un `title` — {@see AppDatabaseChannel}.
     *
     * @return array{type: NotificationType, title: string, data: array<string,mixed>}
     */
    public function toAppNotification(object $notifiable): array
    {
        return [
            'type' => NotificationType::System,
            'title' => __('agency_upgrade.notifications.kyc_reminder.subject'),
            'data' => $this->toArray($notifiable),
        ];
    }

    /** @return array<string,mixed> */
    public function toArray(object $notifiable): array
    {
        return [
            'kind' => 'agency_upgrade_kyc_reminder',
            'agency_id' => $this->upgradeRequest->agency_id,
            'request_id' => $this->upgradeRequest->id,
        ];
    }

    protected function kycUrl(): string
    {
        return LienFront::base().'/app/agency/kyc';
    }
}
