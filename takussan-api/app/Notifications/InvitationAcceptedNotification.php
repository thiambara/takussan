<?php

namespace App\Notifications;

use App\Models\Invitation;
use App\Models\MaintenanceRequest;
use App\Notifications\Concerns\RetriesWithBackoff;
use App\Support\MarkdownText;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;

/**
 * TCK-249 — fired when an invitation is accepted, addressed to the
 * inviter so they get visibility on their pending pipeline.
 *
 * TCK-1335 — en file : son échec ne remonte plus à l'acceptation. Elle attend entre deux
 * essais et journalise son échec (`RetriesWithBackoff`, TCK-1352).
 */
class InvitationAcceptedNotification extends Notification implements ShouldQueue
{
    use Queueable;
    use RetriesWithBackoff;

    public function __construct(public readonly Invitation $invitation) {}

    /** @return array<int,string> */
    public function via(object $notifiable): array
    {
        return ['mail'];
    }

    public function toMail(object $notifiable): MailMessage
    {
        $email = $this->invitation->inviteeContact();
        $role = __('invitations.roles.'.$this->invitation->role);

        $intervention = $this->intervention();

        return (new MailMessage)
            ->subject(__('notifications.invitation_accepted.subject', ['email' => $email]))
            ->greeting(__('notifications.invitation_accepted.greeting'))
            ->line(__('notifications.invitation_accepted.intro', [
                'email' => MarkdownText::escape((string) $email),
                'role' => $role,
            ]))
            // P305.05 (TCK-3593) — l'invité entré sans répondre : l'agence apprend POUR quelle intervention il est là.
            ->lineIf($intervention !== null, __('notifications.invitation_accepted.intervention', [
                'title' => MarkdownText::escape((string) $intervention?->title),
                'reference' => $intervention?->reference() ?? '',
            ]))
            ->salutation(__('notifications.salutation'));
    }

    /** L'intervention jointe à l'invitation, si elle est bien de l'agence qui invite (comme `PublicInvitationPreviewResource`). */
    private function intervention(): ?MaintenanceRequest
    {
        $id = (int) data_get($this->invitation->metadata, 'from_maintenance_request_id');
        if ($id <= 0 || $this->invitation->agency_id === null) {
            return null;
        }

        return MaintenanceRequest::query()
            ->whereKey($id)
            ->whereRelation('property', 'agency_id', $this->invitation->agency_id)
            ->first();
    }
}
