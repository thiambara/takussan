<?php

namespace App\Notifications\Channels;

use App\Models\User;
use App\Notifications\CodedNotification;
use App\Notifications\Concerns\SupportsSms;
use App\Services\Notifications\PreferenceResolver;
use App\Services\Notifications\Sms\DeferredSmsGuard;
use App\Services\Notifications\Sms\PhoneNumber;
use App\Services\Notifications\Sms\SmsResult;
use App\Services\Notifications\Sms\SmsRouterDriver;
use Illuminate\Contracts\Config\Repository as ConfigRepository;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Notifications\AnonymousNotifiable;
use Illuminate\Notifications\Notification;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;

/**
 * TCK-102 — Laravel notification channel that bridges
 * `$notifiable->notify($n)` onto {@see SmsRouterDriver}.
 *
 * Pre-flight checks (in order):
 *   1. Notification must implement {@see SupportsSms} and return
 *      `shouldSendSms()=true` (covers AC10 — non-critical opt-out).
 *   2. Recipient must have a phone number.
 *   3. User opt-in via PreferenceResolver — bypassed when the
 *      Notification is `isCriticalSms()=true`. TCK-2464 : sans événement
 *      déclaré, un non critique est REFUSÉ (fermé par défaut) ; un
 *      destinataire non-`User` est l'exception écrite d'`isOptedIn()`.
 *   4. Rate limit: 5 SMS / hour / user (configurable). Counted before
 *      any provider is touched (AC13). Critical SMS count in a bucket of
 *      their own, same bound (TCK-799). TCK-3638 (P308.05) : a critical SMS
 *      that every provider plainly refused gives its slot back; an ambiguous
 *      failure keeps it.
 *
 * TCK-588 — un destinataire ROUTÉ (`Notification::route('sms', …)`, un contact sans compte)
 * n'a pas de clé : sa limite se compte par numéro, `sms-channel:phone:{e164}`. Sans elle, il
 * n'en avait aucune.
 */
class SmsChannel
{
    private const RATE_LIMIT_SECONDS = 3600;

    public function __construct(
        private readonly SmsRouterDriver $router,
        private readonly PreferenceResolver $preferences,
        private readonly ConfigRepository $config,
    ) {}

    public function send(object $notifiable, Notification $notification): mixed
    {
        if (! $notification instanceof SupportsSms) {
            return null;
        }
        if (! $notification->shouldSendSms()) {
            return null;
        }
        $phone = $this->resolvePhone($notifiable, $notification);
        if (! $phone) {
            return null;
        }
        if (! PhoneNumber::isValid($phone)) {
            Log::warning('[sms-channel] invalid phone — rejected before routing', [
                // TCK-800 (P11.10) — le suffixe seul, comme `PhoneVerificationService`.
                'phone_suffix' => substr($phone, -4),
                'notification' => $notification::class,
            ]);

            return null;
        }
        // AC11 — user has opted out of SMS (proxied via phone
        // verification). Applies to critical notifications too: an
        // unverified phone cannot receive SMS, period.
        if ($notifiable instanceof User && ! $notifiable->phone_verified_at) {
            return null;
        }
        $isCritical = $notification->isCriticalSms();
        if (! $isCritical && ! $this->isOptedIn($notifiable, $notification)) {
            return null;
        }
        // TCK-590 — un SMS déjà borné au point d'envoi (par numéro et émetteur, par numéro, par
        // acteur : `VisitNotifier`) n'est pas recompté ici. Compté deux fois, la limite horaire
        // générique par numéro rouvrirait le déni de service que la borne par émetteur ferme.
        $dejaBorne = $notification instanceof CodedNotification && $notification->mobileDejaBorne();
        if (! $dejaBorne && ! $this->withinRateLimit($notifiable, $isCritical, $phone)) {
            return null;
        }

        $message = $notification->toSms($notifiable);
        $context = [
            'is_critical' => $isCritical,
            // TCK-766 — un code à usage unique garde le repli sur un échec ambigu.
            'is_otp' => method_exists($notification, 'isOtpSms') && $notification->isOtpSms(),
            // P72.04 (TCK-1354) — le délai de renvoi qu'un accusé `failed` du code lève.
            'otp_resend_key' => method_exists($notification, 'otpResendKey') ? $notification->otpResendKey() : null,
            'event_type' => $this->resolveEventType($notification),
            'agency_id' => AgenceDeLEnvoi::resolve($notifiable, $notification),
            'notification_id' => $this->resolveAppNotificationId($notifiable, $notification),
            ...DeferredSmsGuard::forAccount($notifiable, $notification),
        ];
        // TCK-1346 (P132.04) — un SMS porteur de lien relit son objet s'il est reporté à la nuit.
        if ($notification instanceof CodedNotification && $notification->deferredSmsGuard !== null) {
            $context[DeferredSmsGuard::CONTEXT_KEY] = $notification->deferredSmsGuard;
        }

        $results = $this->router->send($phone, $message, $context);
        if ($isCritical && ! $dejaBorne && self::refusePartout($results)) {
            RateLimiter::decrement(self::rateLimitKey($notifiable, true, $phone), self::RATE_LIMIT_SECONDS);
        }
        // P179.01 (TCK-2155) — un envoi hors file relit le sort du SMS.
        if ($notification instanceof CodedNotification) {
            $notification->smsOutcome?->record($results);
            $this->traceRefusal($notification, $results);
        }

        return $results;
    }

    /**
     * TCK-3638 (P308.05, ADR-0042, amendement du 2026-12-25) — les secondes avant que la borne horaire laisse partir un
     * SMS critique vers ce compte ; 0 quand elle n'est pas atteinte. P339.07 (TCK-4013) — ou vers ce numéro seul, quand
     * l'envoi est routé (`Notification::route('sms', …)`) : la borne s'y compte par numéro.
     */
    public function secondsBeforeCriticalSms(User|string $destinataire): int
    {
        $key = $destinataire instanceof User
            ? self::rateLimitKey($destinataire, true, (string) $destinataire->phone)
            : self::rateLimitKey(new AnonymousNotifiable, true, $destinataire);

        return RateLimiter::tooManyAttempts($key, $this->maxPerHour()) ? max(1, RateLimiter::availableIn($key)) : 0;
    }

    /** @param  array<string, mixed>  $results */
    private static function refusePartout(array $results): bool
    {
        return $results !== [] && array_all($results, fn (mixed $r): bool => $r instanceof SmsResult && $r->isPlainRefusal());
    }

    /**
     * P207.01 (TCK-2157) — un envoi marqué « au plus une fois » (la relance de loyer d'un locataire
     * sans compte) que TOUS les fournisseurs refusent laisse l'activité alertable
     * `ops_critical_job_failed`, rattachée à son objet : rien ne le renverra, et rien d'autre ne
     * dirait lequel est perdu. Ni le numéro, ni les paramètres (ADR-0044 § 2). Un échec ambigu (le
     * fournisseur a pu le recevoir) n'écrit rien.
     *
     * @param  array<string, mixed>  $results
     */
    private function traceRefusal(CodedNotification $notification, array $results): void
    {
        $subject = $notification->smsRefusalSubject;
        if ($subject === null || $results === []) {
            return;
        }
        foreach ($results as $result) {
            if (! $result instanceof SmsResult || $result->status !== SmsResult::STATUS_FAILED || $result->ambiguous) {
                return;
            }
        }

        $activity = activity('Ops')->event('ops_critical_job_failed');
        $class = $subject['type'] ?? null;
        $model = is_string($class) && is_subclass_of($class, Model::class) ? $class::query()->find($subject['id'] ?? null) : null;
        if ($model !== null) {
            $activity->performedOn($model);
        }
        $activity
            ->withProperties([
                'job' => class_basename($notification),
                'code' => $notification->code->value,
                'channel' => 'sms',
                'reason' => 'sms_refused_by_all_providers',
            ])
            ->log('ops_critical_job_failed');
    }

    private function resolvePhone(object $notifiable, Notification $notification): ?string
    {
        $routed = method_exists($notifiable, 'routeNotificationFor')
            ? $notifiable->routeNotificationFor('sms', $notification)
            : null;
        if (is_string($routed) && $routed !== '') {
            return $routed;
        }

        return is_string($notifiable->phone ?? null) ? $notifiable->phone : null;
    }

    private function resolveEventType(Notification $notification): ?string
    {
        return method_exists($notification, 'smsEventType')
            ? (string) $notification->smsEventType()
            : null;
    }

    /**
     * Notifications can opt to attach themselves to an AppNotification
     * row via `appNotificationIdFor($notifiable)`. Returning the id
     * tells the router where to log `delivery_attempts`.
     */
    private function resolveAppNotificationId(object $notifiable, Notification $notification): ?int
    {
        if (! method_exists($notification, 'appNotificationIdFor')) {
            return null;
        }
        $id = $notification->appNotificationIdFor($notifiable);

        return is_int($id) ? $id : null;
    }

    /**
     * TCK-2464 — FERMÉ par défaut. Le consentement d'un utilisateur se lit par événement : une
     * notification non critique qui n'en déclare aucun (`smsEventType()` absent ou vide) n'a rien à
     * lire, et ne part pas — le refus se journalise. Jusqu'au ticket, elle partait.
     *
     * Exception MOTIVÉE (option (a) du ticket, en attendant que le porteur tranche) : un
     * destinataire qui n'est pas un `User` — abonné d'alerte sans compte, contact routé
     * (`AnonymousNotifiable`) — n'a aucune ligne de préférence à lire (`PreferenceResolver` ne
     * prend qu'un `User`). Il passe, événement déclaré ou non, comme avant le ticket ; son
     * consentement relève de l'émetteur (pour l'abonné d'alerte : la double confirmation
     * d'ADR-0050). Le fermer couperait les SMS de tous les destinataires sans compte.
     */
    private function isOptedIn(object $notifiable, Notification $notification): bool
    {
        if (! $notifiable instanceof User) {
            return true;
        }
        $eventType = $this->resolveEventType($notification);
        if ($eventType === null || $eventType === '') {
            Log::warning('[sms-channel] non-critical notification without a preference event — refused', [
                'notification' => $notification::class,
                'user_id' => $notifiable->getKey(),
            ]);

            return false;
        }

        return $this->preferences->shouldSend($notifiable, $eventType, PreferenceResolver::CHANNEL_SMS);
    }

    private function withinRateLimit(object $notifiable, bool $isCritical, string $phone): bool
    {
        $key = self::rateLimitKey($notifiable, $isCritical, $phone);
        if (RateLimiter::tooManyAttempts($key, $this->maxPerHour())) {
            Log::info('[sms-channel] rate limit hit — skipping', [
                'user_id' => method_exists($notifiable, 'getKey') ? $notifiable->getKey() : null,
                'is_critical' => $isCritical,
            ]);

            return false;
        }
        RateLimiter::hit($key, self::RATE_LIMIT_SECONDS);

        return true;
    }

    private function maxPerHour(): int
    {
        return (int) $this->config->get('sms.rate_limit.per_user_per_hour', 5);
    }

    /**
     * TCK-799 (P11.05) — un SMS critique (code de signature, alerte de sécurité) a son propre seau, à la même borne :
     * les rappels ne l'épuisent plus, ni lui les rappels.
     */
    private static function rateLimitKey(object $notifiable, bool $isCritical, string $phone): string
    {
        $userId = method_exists($notifiable, 'getKey') ? $notifiable->getKey() : null;

        return ($isCritical ? 'sms-channel:critical:' : 'sms-channel:').($userId
            ? "user:{$userId}"
            : 'phone:'.PhoneNumber::normalize($phone));
    }
}
