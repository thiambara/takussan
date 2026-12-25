<?php

namespace App\Services\Notifications\Sms;

/**
 * TCK-102 — Outcome of a single (provider, recipient) attempt.
 *
 * `deferred_to_fallback` is distinct from `failed`: it signals a quota
 * or quiet-hours bypass — the provider was not actually broken, so it
 * must not pollute provider-level error metrics.
 */
class SmsResult
{
    public const STATUS_SENT = 'sent';

    public const STATUS_FAILED = 'failed';

    public const STATUS_DEFERRED_TO_FALLBACK = 'deferred_to_fallback';

    public const STATUS_DELIVERED = 'delivered';

    /** Raison d'un SMS remis à la nuit par les heures calmes ({@see SmsRouterDriver}). */
    public const REASON_QUIET_HOURS = 'quiet_hours';

    public function __construct(
        public readonly string $to,
        public readonly string $provider,
        public readonly string $status,
        public readonly ?string $providerMessageId = null,
        public readonly ?string $failureReason = null,
        public readonly ?float $costEstimate = null,
        public readonly ?int $segmentsCount = null,
        public readonly ?\DateTimeImmutable $sentAt = null,
        public readonly ?\DateTimeImmutable $deliveredAt = null,
        // TCK-766 — le fournisseur a pu accepter le message (délai dépassé, 5xx) :
        // voir AmbiguousDelivery. Il décide du repli et n'est pas persisté.
        public readonly bool $ambiguous = false,
        // TCK-3638 (P308.05) — un fournisseur appelé AVANT celui-ci pour le même numéro a pu accepter le message : ce
        // résultat est un refus franc, l'envoi ne l'est pas. Lu par la borne horaire de `SmsChannel` seulement.
        public readonly bool $ambiguousEarlier = false,
    ) {}

    public function afterAmbiguousFailure(): self
    {
        return new self(...[...get_object_vars($this), 'ambiguousEarlier' => true]);
    }

    /** Refusé sans doute possible : ni ce fournisseur, ni un autre avant lui, n'a pu accepter le message. */
    public function isPlainRefusal(): bool
    {
        return $this->status === self::STATUS_FAILED && ! $this->ambiguous && ! $this->ambiguousEarlier;
    }

    public static function sent(
        string $to,
        string $provider,
        string $providerMessageId,
        ?int $segmentsCount = null,
        ?float $costEstimate = null,
    ): self {
        return new self(
            to: $to,
            provider: $provider,
            status: self::STATUS_SENT,
            providerMessageId: $providerMessageId,
            segmentsCount: $segmentsCount,
            costEstimate: $costEstimate,
            sentAt: new \DateTimeImmutable,
        );
    }

    public static function failed(string $to, string $provider, string $reason, bool $ambiguous = false): self
    {
        return new self(
            to: $to,
            provider: $provider,
            status: self::STATUS_FAILED,
            failureReason: $reason,
            sentAt: new \DateTimeImmutable,
            ambiguous: $ambiguous,
        );
    }

    public static function deferred(string $to, string $provider, string $reason): self
    {
        return new self(
            to: $to,
            provider: $provider,
            status: self::STATUS_DEFERRED_TO_FALLBACK,
            failureReason: $reason,
            sentAt: new \DateTimeImmutable,
        );
    }

    /**
     * @return array<string,mixed>
     */
    public function toAttempt(int $attempt): array
    {
        $entry = [
            'attempt' => $attempt,
            'provider' => $this->provider,
            'to' => $this->to,
            'status' => $this->status,
            'provider_message_id' => $this->providerMessageId,
            'failure_reason' => $this->failureReason,
            'cost_estimate' => $this->costEstimate,
            'segments_count' => $this->segmentsCount,
            'sent_at' => $this->sentAt?->format(DATE_ATOM),
        ];
        if ($this->deliveredAt) {
            $entry['delivered_at'] = $this->deliveredAt->format(DATE_ATOM);
        }

        return $entry;
    }

    public function isTerminalSuccess(): bool
    {
        return $this->status === self::STATUS_SENT;
    }

    public function shouldFallback(): bool
    {
        return $this->status === self::STATUS_FAILED
            || $this->status === self::STATUS_DEFERRED_TO_FALLBACK;
    }
}
