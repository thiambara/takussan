<?php

namespace App\Notifications;

use App\Models\AccountDeletionRequest;
use App\Notifications\Channels\SmsChannel;
use App\Notifications\Concerns\RepliSmsSansEmail;
use App\Notifications\Concerns\RetriesWithBackoff;
use App\Notifications\Concerns\SupportsSms;
use App\Services\Notifications\NotificationRenderer;
use App\Support\LienFront;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Notifications\Messages\MailMessage;
use Illuminate\Notifications\Notification;
use Illuminate\Queue\Attributes\DeleteWhenMissingModels;
use Throwable;

/**
 * TCK-080 — J-N reminder (default J-7) before irreversible deletion.
 *
 * TCK-1390 (P142.03) — `account:execute-deletions` marque le rappel envoyé dès sa mise en file.
 * Si le worker abandonne l'envoi, {@see failed()} remet `reminder_sent_at` à nul, pour que le
 * passage suivant le renvoie, et reporte la suppression du temps écoulé depuis la marque : sans
 * cela, le compte était supprimé à `scheduled_for` sans que son titulaire ait été prévenu.
 *
 * TCK-1750 (P166.01) — `#[DeleteWhenMissingModels]` : `cancelDeletion` supprime la demande pour de
 * bon ; annulée avant le passage du worker, l'avis n'a plus d'objet et sort de la file sans échec
 * (il levait `ModelNotFoundException` et laissait une ligne `failed_jobs`).
 *
 * TCK-2051 (P193.04) — hors préférences (`MobileClassEventsTest::HORS_PREFERENCES`) : le SMS n'est
 * qu'un repli pour un compte sans e-mail, critique (`isCriticalSms()`), que `SmsChannel` envoie sans
 * lire la matrice. Lui ouvrir une case ouvrirait une case qui ne commande rien.
 */
#[DeleteWhenMissingModels]
class AccountDeletionReminderNotification extends Notification implements ShouldQueue, SupportsSms
{
    use Queueable;
    use RepliSmsSansEmail;
    use RetriesWithBackoff {
        failed as journaliserEchec;
    }

    /** TCK-747 (P11.04) — les avis du compte partent par la file urgente, hors de la requête ; le SMS d'un compte sans e-mail aussi (TCK-2051). */
    public function viaQueues(): array
    {
        return ['mail' => 'notifications-urgent', SmsChannel::class => 'notifications-urgent'];
    }

    public function __construct(public readonly AccountDeletionRequest $request) {}

    public function failed(?Throwable $e): void
    {
        $this->journaliserEchec($e);

        $request = $this->request->fresh();
        if ($request === null || $request->executed_at !== null || $request->reminder_sent_at === null) {
            return;
        }

        $retard = (int) max(0, $request->reminder_sent_at->diffInSeconds(now(), false));

        $request->forceFill([
            'reminder_sent_at' => null,
            'scheduled_for' => $request->scheduled_for?->copy()->addSeconds($retard),
        ])->save();
    }

    public function toMail(object $notifiable): MailMessage
    {
        $scheduledFor = $this->dateDeSuppression($notifiable);
        $daysRemaining = (string) max(0, $this->request->daysRemaining());
        $cancelUrl = LienFront::vers('/app/profile');

        return (new MailMessage)
            ->subject(__('notifications.account_deletion_reminder.subject', ['days' => $daysRemaining]))
            ->greeting(__('notifications.account_deletion_reminder.greeting'))
            // TCK-3908 — décidée par la plateforme : « si vous changez d'avis » ne s'adresse pas à qui n'a rien demandé.
            ->line(__('notifications.account_deletion_reminder.'.($this->request->decidedByPlatform() ? 'intro_decided' : 'intro'), [
                'days' => $daysRemaining,
                'date' => $scheduledFor,
            ]))
            ->action(__('notifications.account_deletion_reminder.action'), $cancelUrl)
            ->line(__('notifications.account_deletion_reminder.'.($this->request->decidedByPlatform() ? 'ignore_decided' : 'ignore')))
            ->salutation(__('notifications.salutation'));
    }

    /** P193.04 (TCK-2051) — un compte sans e-mail : SMS au numéro vérifié. */
    public function toSms(object $notifiable): string
    {
        return __('notifications.account_deletion_reminder.sms', [
            'days' => (string) max(0, $this->request->daysRemaining()),
            'date' => $this->dateDeSuppression($notifiable),
        ]);
    }

    /** TCK-2325 (P128.03) — la date de suppression en `LL`, celle du fuseau du destinataire. */
    private function dateDeSuppression(object $notifiable): string
    {
        return app(NotificationRenderer::class)->formatDate(
            $this->request->scheduled_for,
            app()->getLocale(),
            NotificationRenderer::timezoneOf($notifiable),
        );
    }
}
