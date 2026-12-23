<?php

namespace App\Services\Notifications\Sms;

use App\Models\NotificationDeliveryAttempt;
use App\Services\Pont\Canaux\SuiviDesSms;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

/**
 * TCK-102 / TCK-110 — Apply a DLR webhook update to one row of
 * {@see NotificationDeliveryAttempt}, looked up by the unique
 * `(provider, provider_message_id)` index. This replaces the legacy
 * JSON-column `LIKE '%…%'` scan, removing both the full-table-scan
 * cost and the substring-collision ambiguity (`mtg-77` vs `mtg-770`).
 */
class DeliveryAttemptUpdater
{
    public function __construct(
        private readonly SuiviDesSms $pont,
        private readonly OtpLateFailureMemory $otpFailures = new OtpLateFailureMemory,
    ) {}

    /**
     * P36.02 (TCK-796) — la précédence des accusés SMS, poussés comme tirés : `failed` est le rang
     * le plus haut, puis `delivered`, puis `sent`. Un accusé de rang inférieur arrivé après (tardif,
     * renvoyé par le fournisseur ou rejoué par `WebhookReplayer`) est ignoré. Les trois routes
     * poussées (Orange, Mtarget, LAfricaMobile) l'appliquent comme le pulling Mtarget
     * (`DlrReportApplier`) : jusqu'à TCK-796, elles gardaient le dernier écrit, et un `sent` tardif
     * effaçait un `delivered` et son `delivered_at`.
     */
    public const SMS_STATUS_PRECEDENCE = [
        SmsResult::STATUS_SENT,
        SmsResult::STATUS_DELIVERED,
        SmsResult::STATUS_FAILED,
    ];

    /**
     * @param  list<string>|null  $statusPrecedence  Optional low→high status
     *                                               ordering. When given, an incoming status whose rank is lower than the
     *                                               attempt's current status is ignored (no regression). Used by WhatsApp,
     *                                               whose DLRs progress `sent → delivered` and can arrive out of order or
     *                                               be replayed by Meta, and by every SMS DLR path with
     *                                               {@see self::SMS_STATUS_PRECEDENCE}; payment callers omit it and keep
     *                                               last-write semantics.
     * @param  (\Closure(NotificationDeliveryAttempt): void)|null  $onLateFailure  P72.01 (TCK-1092) —
     *                                                                             appelé après la transaction, une seule
     *                                                                             fois : quand la tentative PASSE à `failed`,
     *                                                                             jamais sur un accusé rejoué.
     * @return bool true if a row was actually updated, false if the
     *              webhook payload didn't match any tracked attempt.
     */
    public function applyStatus(
        string $provider,
        string $providerMessageId,
        string $newStatus,
        ?int $hintNotificationId = null,
        ?string $failureReason = null,
        ?\DateTimeInterface $deliveredAt = null,
        ?array $statusPrecedence = null,
        ?\Closure $onLateFailure = null,
    ): bool {
        if ($providerMessageId === '') {
            return false;
        }

        $failed = null;
        $matched = DB::transaction(function () use (
            $provider, $providerMessageId, $newStatus, $hintNotificationId, $failureReason, $deliveredAt, $statusPrecedence, &$failed
        ): bool {
            $query = NotificationDeliveryAttempt::query()
                ->where('provider', $provider)
                ->where('provider_message_id', $providerMessageId);
            if ($hintNotificationId) {
                $query->where('app_notification_id', $hintNotificationId);
            }
            // Lock the matched attempt so a concurrent send/append on the
            // same notification can't clobber the status we're about to
            // write.
            $attempt = $query->lockForUpdate()->first();
            if (! $attempt) {
                return false;
            }
            if ($attempt->status === $newStatus) {
                return true;
            }
            // Monotonic guard: never let a lower-ranked status overwrite a
            // higher one (e.g. a late/replayed WhatsApp `sent` clobbering an
            // already-`delivered` attempt and wiping `delivered_at`).
            if ($statusPrecedence !== null) {
                $currentRank = array_search($attempt->status, $statusPrecedence, true);
                $newRank = array_search($newStatus, $statusPrecedence, true);
                if ($currentRank !== false && $newRank !== false && $newRank < $currentRank) {
                    return true;
                }
            }
            $attempt->forceFill([
                'status' => $newStatus,
                // P124.02 (TCK-1254) — le motif vient du fournisseur, sans borne : un texte de plus de
                // 255 caractères faisait lever l'écriture (`varchar(255)`), rendre 500 au webhook et
                // laisser la tentative `sent`. Même borne que WhatsApp (TCK-1046), en caractères.
                'failure_reason' => $failureReason !== null ? mb_substr($failureReason, 0, 255) : null,
                'delivered_at' => $deliveredAt,
            ])->save();
            if ($newStatus === SmsResult::STATUS_FAILED) {
                $failed = $attempt;
            }

            return true;
        });

        if ($failed !== null) {
            $this->lateFailure($failed);
            if ($onLateFailure !== null) {
                $onLateFailure($failed);
            }
        }

        // TCK-3109 (P253.09) — le même accusé avance le relais du pont que ce SMS portait, s'il y en a un.
        $this->pont->accuse($provider, $providerMessageId, $newStatus, $failureReason, $deliveredAt);

        return $matched;
    }

    /**
     * P72.05 (TCK-1091) — un accusé `failed` arrive toujours après l'acceptation de l'envoi : sans
     * cette ligne, l'échec ne se lisait nulle part. Fournisseur, motif et identifiant de tentative ;
     * jamais le numéro.
     */
    private function lateFailure(NotificationDeliveryAttempt $attempt): void
    {
        Log::warning('[delivery] accusé failed reçu après coup', [
            'provider' => $attempt->provider,
            'failure_reason' => $attempt->failure_reason,
            'attempt_id' => $attempt->id,
        ]);

        // P72.03 (TCK-1093) — un code à usage unique saute ce fournisseur à son renvoi.
        $this->otpFailures->recordFailure($attempt->provider, $attempt->provider_message_id);
    }
}
