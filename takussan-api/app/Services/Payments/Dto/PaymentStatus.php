<?php

namespace App\Services\Payments\Dto;

use App\Services\Payments\PaymentDates;

/**
 * Provider-side status snapshot returned by `verify()`. We deliberately
 * keep this distinct from `App\Models\Enums\PaymentStatus` — drivers
 * report their own vocabulary (e.g. `succeeded`, `pending`, `failed`)
 * and the orchestrator translates to our domain enum.
 */
final class PaymentStatus
{
    public const SUCCESS = 'success';

    public const PENDING = 'pending';

    public const FAILED = 'failed';

    public const REFUNDED = 'refunded';

    /**
     * @param  array<string,mixed>  $rawPayload
     * @param  string|null  $providerAt  l'heure du paiement selon le fournisseur ({@see PaymentDates::providerInstant()}),
     *                                   d'un succès seulement
     */
    public function __construct(
        public readonly string $status,
        public readonly string $transactionId,
        public readonly array $rawPayload = [],
        public readonly ?string $providerAt = null,
    ) {}
}
