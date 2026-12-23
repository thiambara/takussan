<?php

namespace App\Notifications\Channels;

use App\Exceptions\WhatsappUndelivered;
use App\Jobs\SendSmsAfterLateWhatsappFailureJob;
use App\Models\AppNotification;
use App\Models\NotificationDeliveryAttempt;
use App\Models\User;
use App\Models\WhatsappContact;
use App\Notifications\CodedNotification;
use App\Notifications\Concerns\SupportsSms;
use App\Notifications\Concerns\SupportsWhatsapp;
use App\Services\Notifications\PreferenceResolver;
use App\Services\Notifications\Sms\DeferredSmsGuard;
use App\Services\Notifications\Sms\IntegrationLocator;
use App\Services\Notifications\Sms\PhoneNumber;
use App\Services\Notifications\Sms\SmsRouterDriver;
use App\Services\Notifications\Whatsapp\ServiceWindow;
use App\Services\Notifications\Whatsapp\TemplateResolver;
use App\Services\Notifications\Whatsapp\WhatsappDriverInterface;
use App\Services\Notifications\Whatsapp\WhatsappMessage;
use App\Services\Notifications\Whatsapp\WhatsappResult;
use App\Services\Notifications\Whatsapp\WhatsappTemplateRef;
use App\Support\Logging\SafeExceptionContext;
use Illuminate\Contracts\Config\Repository as ConfigRepository;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;

/**
 * TCK-282 — Laravel notification channel that bridges
 * `$notifiable->notify($n)` onto the WhatsApp Cloud API, with an automatic
 * cross-channel fallback to SMS. Mirror of {@see SmsChannel}, mono-provider.
 *
 * Pre-flight checks (return null = no mobile send at all):
 *   1. Notification implements {@see SupportsWhatsapp} & `shouldSendWhatsapp()`.
 *   2. Recipient has a valid phone.
 *   3. Gate `phone_verified_at` (applies to critical too).
 *   4. Opt-in via PreferenceResolver (`whatsapp`) — bypassed when critical.
 *   5. Rate limit `whatsapp-channel:user:{id}` — bypassed when critical (AC7).
 *
 * Routing then decides the message form:
 *   - contact opted-out          → ineligible → SMS fallback (AC4)
 *   - service window open         → free-form text             (AC1)
 *   - window closed + template    → approved template           (AC2)
 *   - window closed, no template  → ineligible → SMS fallback
 *
 * TCK-588 — un destinataire ROUTÉ (contact sans compte) n'a ni préférence ni clé : WhatsApp
 * exige alors qu'il y ait consenti (`opted_in`), sinon SMS ; sa limite se compte par numéro,
 * `whatsapp-channel:phone:{e164}`. Le gabarit se cherche par `whatsappTemplateEvent()` quand la
 * notification le déclare — l'événement de préférence et celui du registre ne sont pas le même.
 *
 * A hard WhatsApp failure also rolls over to SMS (AC3). Exactly one mobile
 * channel is delivered; the SMS opt-in is NOT re-checked on fallback (the
 * user already consented to a mobile message for this event) — only the
 * `phone_verified_at` gate, already passed above, stands.
 */
class WhatsappChannel
{
    public function __construct(
        private readonly WhatsappDriverInterface $driver,
        private readonly SmsRouterDriver $smsRouter,
        private readonly PreferenceResolver $preferences,
        private readonly ServiceWindow $serviceWindow,
        private readonly TemplateResolver $templates,
        private readonly ConfigRepository $config,
        private readonly IntegrationLocator $integrations,
    ) {}

    public function send(object $notifiable, Notification $notification): mixed
    {
        if (! $notification instanceof SupportsWhatsapp || ! $notification->shouldSendWhatsapp()) {
            return null;
        }
        $phone = $this->resolvePhone($notifiable, $notification);
        if (! $phone) {
            return null;
        }
        if (! PhoneNumber::isValid($phone)) {
            Log::warning('[whatsapp-channel] invalid phone — rejected', [
                // TCK-800 (P11.10) — le suffixe seul, comme `PhoneVerificationService`.
                'phone_suffix' => substr($phone, -4),
                'notification' => $notification::class,
            ]);

            return null;
        }
        // Gate: an unverified phone can never receive a mobile message —
        // applies to critical notifications too.
        if ($notifiable instanceof User && ! $notifiable->phone_verified_at) {
            return null;
        }

        $isCritical = $notification->isCriticalWhatsapp();
        if (! $isCritical && ! $this->isOptedIn($notifiable, $notification)) {
            return null;
        }
        // TCK-590 — même règle que `SmsChannel` : borné au point d'envoi, pas recompté ici.
        $dejaBorne = $notification instanceof CodedNotification && $notification->mobileDejaBorne();
        if (! $isCritical && ! $dejaBorne && ! $this->withinRateLimit($notifiable, $phone)) {
            return null;
        }

        $context = [
            'is_critical' => $isCritical,
            'event_type' => $this->resolveEventType($notification),
            'agency_id' => AgenceDeLEnvoi::resolve($notifiable, $notification),
            'notification_id' => $this->resolveAppNotificationId($notifiable, $notification),
        ];

        // Resolve the message form against the service window + consent.
        $contact = $this->resolveContact($phone);
        $message = $this->resolveMessage($notifiable, $notification, $contact, $context['event_type']);

        if ($message === null) {
            // WhatsApp ineligible (opted-out, or out-of-window without an
            // approved template) — record a deferred attempt then roll to SMS
            // without touching the provider.
            $deferred = WhatsappResult::deferred($phone, $this->driver->id(), $this->ineligibilityReason($contact, $notifiable));
            $this->logAttempt($context, 1, $deferred);

            return $this->fallbackToSms($notifiable, $notification, $phone, $context, $deferred);
        }

        // TCK-2326 (P203.05) — l'intégration que le pilote va prendre : même clé, même cache
        // (`IntegrationLocator`, le temps de la requête ou du job).
        $integrationId = $this->integrations
            ->find($context['agency_id'], (string) $this->config->get('whatsapp.integration_provider', 'whatsapp_cloud'))?->id;
        $results = $this->driver->send($phone, $message, $context);
        $result = $results[$phone] ?? WhatsappResult::failed($phone, $this->driver->id(), 'whatsapp_no_result');
        $this->logAttempt($context, 1, $result, $integrationId);

        if ($result->isTerminalSuccess()) {
            return $results;
        }
        // TCK-766 (P27.02) — Meta a pu accepter le message (délai dépassé, 5xx) : le
        // renvoyer par SMS le ferait recevoir deux fois. Seul un échec sûr se replie.
        if ($result->ambiguous) {
            return ['whatsapp' => $result];
        }

        return $this->fallbackToSms($notifiable, $notification, $phone, $context, $result);
    }

    /**
     * TCK-2871 — ce canal, à cet instant, se replierait-il sur le SMS SANS rien tenter sur WhatsApp ?
     * Vrai quand WhatsApp est inéligible ({@see resolveMessage()} rend `null` : désinscrit, sans
     * consentement, hors fenêtre sans gabarit approuvé) et que la notification accepte le repli : le
     * texte qui part est alors celui de `toSms()`. Faux pour un numéro absent ou invalide. À appeler
     * sous la langue de l'envoi (le gabarit se cherche par langue). Ne dit rien d'un échec du
     * fournisseur, qui se replie aussi, mais plus tard.
     */
    public function seReplieraitSurSms(object $notifiable, Notification $notification): bool
    {
        $phone = $this->resolvePhone($notifiable, $notification);
        if (! $phone || ! PhoneNumber::isValid($phone)) {
            return false;
        }
        if (method_exists($notification, 'smsFallbackAllowed') && ! $notification->smsFallbackAllowed()) {
            return false;
        }

        return $this->resolveMessage($notifiable, $notification, $this->resolveContact($phone), $this->resolveEventType($notification)) === null;
    }

    /**
     * Decide the WhatsApp message to send, or null when WhatsApp is not a
     * viable channel for this recipient right now (→ SMS fallback).
     */
    private function resolveMessage(
        object $notifiable,
        Notification $notification,
        ?WhatsappContact $contact,
        ?string $eventType,
    ): ?WhatsappMessage {
        if ($contact && $contact->isOptedOut()) {
            return null;
        }
        // TCK-588 — un destinataire sans compte ne reçoit WhatsApp que s'il y a consenti.
        if (! $notifiable instanceof User && $contact?->opt_in_status !== WhatsappContact::OPT_IN_OPTED_IN) {
            return null;
        }
        // P203.05 (TCK-2326) — TCK-2980 : le pont entrant écrit désormais `last_inbound_at` (tout message
        // reçu sur le numéro des notifications). Cette lecture reste PAR CONTACT : la fenêtre de Meta se compte
        // par numéro d'entreprise, que lit `ServiceWindow::isOpenFor()` (relais entrants) — à brancher ici
        // quand le pilote dira quel numéro d'entreprise envoie (TCK-2981).
        if ($this->serviceWindow->isOpen($contact)) {
            return WhatsappMessage::text($notification->toWhatsapp($notifiable));
        }
        // Outside the window: an approved template is mandatory (Meta).
        $template = $this->resolveTemplateRef($notifiable, $notification, $eventType);

        return $template ? WhatsappMessage::template($template) : null;
    }

    /**
     * TCK-283 — Resolve the approved Meta template to use outside the
     * service window. A notification may carry its own self-contained
     * {@see WhatsappTemplateRef}; otherwise the registry is consulted for an
     * approved `event + locale` row. Null → no approved template → SMS
     * fallback.
     */
    private function resolveTemplateRef(
        object $notifiable,
        Notification $notification,
        ?string $eventType,
    ): ?WhatsappTemplateRef {
        $ref = $notification->whatsappTemplate($notifiable);
        if ($ref !== null) {
            return $ref;
        }
        $templateEvent = method_exists($notification, 'whatsappTemplateEvent')
            ? (string) $notification->whatsappTemplateEvent()
            : $eventType;
        if (! $templateEvent) {
            return null;
        }
        $params = method_exists($notification, 'whatsappTemplateParams')
            ? (array) $notification->whatsappTemplateParams($notifiable)
            : [];

        return $this->templates->resolve($templateEvent, app()->getLocale(), array_values($params));
    }

    private function ineligibilityReason(?WhatsappContact $contact, object $notifiable): string
    {
        if ($contact && $contact->isOptedOut()) {
            return 'contact_opted_out';
        }
        if (! $notifiable instanceof User && $contact?->opt_in_status !== WhatsappContact::OPT_IN_OPTED_IN) {
            return 'contact_not_opted_in';
        }

        return 'outside_window_no_template';
    }

    /**
     * Cross-channel fallback: re-dispatch through the SMS router with the
     * same delivery context. The SMS router records its own attempts.
     *
     * @param  array<string,mixed>  $context
     * @return array<string,mixed>
     */
    private function fallbackToSms(
        object $notifiable,
        Notification $notification,
        string $phone,
        array $context,
        WhatsappResult $whatsappResult,
    ): array {
        // TCK-599 (ADR-0050, décision de session 3) — une notification peut refuser le repli : une
        // alerte de recherche ne part jamais par SMS (coût), même quand WhatsApp échoue.
        if (method_exists($notification, 'smsFallbackAllowed') && ! $notification->smsFallbackAllowed()) {
            // P179.02 (TCK-1795) — sans repli, un échec SÛR du fournisseur ne laisse aucune trace
            // que l'appelant voie. La notification qui juge l'envoi le demande : le canal lève.
            // Ni un échec ambigu (rendu plus haut), ni une inéligibilité (`deferred`) ne lèvent.
            if ($whatsappResult->status === WhatsappResult::STATUS_FAILED
                && method_exists($notification, 'throwsWhenWhatsappFails')
                && $notification->throwsWhenWhatsappFails($notifiable)) {
                throw new WhatsappUndelivered;
            }

            return ['whatsapp' => $whatsappResult];
        }

        $body = $notification instanceof SupportsSms
            ? $notification->toSms($notifiable)
            : $notification->toWhatsapp($notifiable);

        $smsResults = $this->smsRouter->send($phone, $body, $context + DeferredSmsGuard::forAccount($notifiable, $notification));

        return [
            'whatsapp' => $whatsappResult,
            'sms' => $smsResults,
        ];
    }

    private function resolveContact(string $phone): ?WhatsappContact
    {
        try {
            $normalized = PhoneNumber::normalize($phone);
        } catch (\InvalidArgumentException) {
            return null;
        }

        return WhatsappContact::query()->where('phone', $normalized)->first();
    }

    private function resolvePhone(object $notifiable, Notification $notification): ?string
    {
        $routed = method_exists($notifiable, 'routeNotificationFor')
            ? $notifiable->routeNotificationFor('whatsapp', $notification)
            : null;
        if (is_string($routed) && $routed !== '') {
            return $routed;
        }

        return is_string($notifiable->phone ?? null) ? $notifiable->phone : null;
    }

    private function resolveEventType(Notification $notification): ?string
    {
        if (method_exists($notification, 'whatsappEventType')) {
            return (string) $notification->whatsappEventType();
        }
        if (method_exists($notification, 'smsEventType')) {
            return (string) $notification->smsEventType();
        }

        return null;
    }

    private function resolveAppNotificationId(object $notifiable, Notification $notification): ?int
    {
        if (! method_exists($notification, 'appNotificationIdFor')) {
            return null;
        }
        $id = $notification->appNotificationIdFor($notifiable);

        return is_int($id) ? $id : null;
    }

    /**
     * TCK-2464 — FERMÉ par défaut, même règle que {@see SmsChannel::isOptedIn()} : une notification
     * non critique sans événement de préférence ne part pas, et le refus se journalise. Ici plus
     * encore qu'au SMS : le repli SMS de ce canal ne relit pas le consentement SMS, une porte ouverte
     * ici l'était donc aussi pour le SMS.
     *
     * Exception MOTIVÉE (option (a) du ticket, en attendant que le porteur tranche) : un
     * destinataire non-`User` (abonné d'alerte sans compte, contact routé) n'a aucune ligne de
     * préférence à lire ; pour WhatsApp, `resolveMessage()` exige en plus que son contact soit
     * `opted_in` (TCK-588), sinon repli SMS.
     */
    private function isOptedIn(object $notifiable, Notification $notification): bool
    {
        if (! $notifiable instanceof User) {
            return true;
        }
        $eventType = $this->resolveEventType($notification);
        if ($eventType === null || $eventType === '') {
            Log::warning('[whatsapp-channel] non-critical notification without a preference event — refused', [
                'notification' => $notification::class,
                'user_id' => $notifiable->getKey(),
            ]);

            return false;
        }

        return $this->preferences->shouldSend($notifiable, $eventType, PreferenceResolver::CHANNEL_WHATSAPP);
    }

    private function withinRateLimit(object $notifiable, string $phone): bool
    {
        // TCK-599 — la clé `user:{id}` n'est celle que d'un `User` : un abonné sans compte est aussi un
        // modèle, et son identifiant aurait partagé le compteur de l'utilisateur de même numéro.
        $userId = $notifiable instanceof User ? $notifiable->getKey() : null;
        $key = $userId
            ? "whatsapp-channel:user:{$userId}"
            : 'whatsapp-channel:phone:'.PhoneNumber::normalize($phone);
        $maxAttempts = (int) $this->config->get('whatsapp.rate_limit.per_user_per_hour', 10);
        if (RateLimiter::tooManyAttempts($key, $maxAttempts)) {
            Log::info('[whatsapp-channel] rate limit hit — skipping', ['user_id' => $userId]);

            return false;
        }
        RateLimiter::hit($key, 3600);

        return true;
    }

    /**
     * P207.02 (TCK-2159) — un envoi sans notification (un contact sans compte) écrit sa tentative
     * aussi, sans rattachement, comme le SMS depuis TCK-799 : l'accusé de Meta la retrouve par
     * `(provider, provider_message_id)` et l'indicateur de santé la compte. Le repli SMS tardif
     * l'ignore ({@see SendSmsAfterLateWhatsappFailureJob}) : le secours d'un contact ne vaut que pour
     * l'échec immédiat.
     *
     * TCK-2326 (P203.05) — la tentative garde l'agence de l'envoi et l'intégration prise ; aucune
     * quand le pilote n'a pas été appelé (contact inéligible).
     *
     * @param  array<string,mixed>  $context
     */
    private function logAttempt(array $context, int $attempt, WhatsappResult $result, ?int $integrationId = null): void
    {
        $notificationId = $context['notification_id'];
        $trace = ['agency_id' => $context['agency_id'], 'integration_id' => $integrationId];
        if (! $notificationId) {
            try {
                // Dans sa propre transaction, comme le SMS : un échec (identifiant en double)
                // n'abandonne pas celle de l'appelant (PostgreSQL, 25P02).
                DB::transaction(fn () => NotificationDeliveryAttempt::query()->create(
                    ['app_notification_id' => null] + $trace + $this->attemptRow($attempt, $result),
                ));
            } catch (\Throwable $e) {
                Log::error('[whatsapp-channel] tentative non enregistrée', [
                    'attempt' => $attempt,
                    'provider' => $result->provider,
                    'status' => $result->status,
                ] + SafeExceptionContext::of($e));
            }

            return;
        }
        try {
            DB::transaction(function () use ($notificationId, $attempt, $result, $trace): void {
                $notification = AppNotification::query()->lockForUpdate()->findOrFail($notificationId);
                NotificationDeliveryAttempt::query()->create(
                    ['app_notification_id' => $notification->id] + $trace + $this->attemptRow($attempt, $result),
                );
            });
        } catch (ModelNotFoundException) {
            // Notification row vanished mid-flight — nothing to attach to.
        }
    }

    /** @return array<string, mixed> */
    private function attemptRow(int $attempt, WhatsappResult $result): array
    {
        return [
            'attempt' => $attempt,
            'provider' => $result->provider,
            'provider_message_id' => $result->providerMessageId,
            'to' => $result->to,
            'status' => $result->status,
            'failure_reason' => $result->failureReason,
            'sent_at' => $result->sentAt,
            'delivered_at' => $result->deliveredAt,
        ];
    }
}
