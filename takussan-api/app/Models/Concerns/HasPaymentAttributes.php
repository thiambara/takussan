<?php

namespace App\Models\Concerns;

use App\Models\Enums\Currency;
use App\Models\Enums\PaymentMethod;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Services\Pdf\PrintedIdentity;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Casts\Attribute;

/**
 * Shared payment attributes (casts, scopes and computed accessors) used by
 * `BookingPayment` and `LeasePayment`.
 *
 * Partial payment semantics:
 *   - `amount` is the total amount **due** for the payment entry.
 *   - The portion effectively paid is stored in `metadata.paid_amount`
 *     (null/missing = 0 when pending, = `amount` when status is `paid`).
 *   - `remaining_amount` is derived: `amount - paid_amount` (never negative).
 */
trait HasPaymentAttributes
{
    public function initializeHasPaymentAttributes(): void
    {
        $this->mergeCasts([
            'amount' => 'decimal:2',
            'currency' => Currency::class,
            'payment_method' => PaymentMethod::class,
            'status' => PaymentStatus::class,
            'paid_at' => 'datetime',
        ]);
    }

    /**
     * Explicit allowed transitions matrix. Any pair not listed here is rejected.
     *
     * Rules:
     *   - `pending`/`partially_paid`/`late` are interchangeable open states and
     *     can move to any terminal state (`paid`, `refunded`) or to `failed`.
     *   - `failed` is recoverable — a retried collection can flow back to any
     *     open state or to `paid`, but not directly to `refunded`.
     *   - `paid` may only be refunded (no retroactive flip to failed).
     *   - `refunded` is terminal.
     *   - `cancelled` (VERIF-596 passe 5, M-E) is terminal, reached only from an unpaid open
     *     state (`pending`, `late`, `failed`): a due that is no longer owed.
     *
     * @var array<string, list<PaymentStatus>>
     */
    protected static array $allowedPaymentTransitions = [];

    /** Posé par les services d'annulation d'un encaissement (ADR-0158), le temps d'une écriture. */
    public bool $annulationDEncaissement = false;

    protected static function paymentTransitionMatrix(): array
    {
        if (self::$allowedPaymentTransitions !== []) {
            return self::$allowedPaymentTransitions;
        }

        $openAndTerminals = [
            PaymentStatus::Paid,
            PaymentStatus::PartiallyPaid,
            PaymentStatus::Late,
            PaymentStatus::Failed,
            PaymentStatus::Refunded,
        ];

        return self::$allowedPaymentTransitions = [
            PaymentStatus::Pending->value => [...$openAndTerminals, PaymentStatus::Cancelled],
            PaymentStatus::PartiallyPaid->value => [
                PaymentStatus::Paid,
                PaymentStatus::PartiallyPaid,
                PaymentStatus::Late,
                PaymentStatus::Failed,
                PaymentStatus::Refunded,
            ],
            PaymentStatus::Late->value => [
                PaymentStatus::Paid,
                PaymentStatus::PartiallyPaid,
                PaymentStatus::Late,
                PaymentStatus::Failed,
                PaymentStatus::Refunded,
                PaymentStatus::Cancelled,
            ],
            PaymentStatus::Failed->value => [
                PaymentStatus::Pending,
                PaymentStatus::Paid,
                PaymentStatus::PartiallyPaid,
                PaymentStatus::Late,
                PaymentStatus::Failed,
                PaymentStatus::Cancelled,
            ],
            PaymentStatus::Paid->value => [
                PaymentStatus::Paid,
                PaymentStatus::Refunded,
            ],
            PaymentStatus::Refunded->value => [
                PaymentStatus::Refunded,
            ],
            PaymentStatus::Cancelled->value => [
                PaymentStatus::Cancelled,
            ],
        ];
    }

    public static function bootHasPaymentAttributes(): void
    {
        static::saving(function ($payment): void {
            // Refund amount must never exceed the total amount, regardless of
            // the write path (service, controller, direct model update).
            if ($payment->isDirty('refund_amount')) {
                $refund = (float) ($payment->getAttributes()['refund_amount'] ?? 0);
                $amount = (float) ($payment->getAttributes()['amount'] ?? 0);
                if ($refund < 0 || $refund > $amount) {
                    abort_code(422, 'payment.refund_amount_invalid');
                }
            }

            // metadata.paid_amount is a monetary value — enforce non-negative numeric.
            if ($payment->isDirty('metadata')) {
                $metadata = $payment->metadata;
                if (is_array($metadata) && array_key_exists('paid_amount', $metadata)) {
                    $metaPaid = $metadata['paid_amount'];
                    if (! is_numeric($metaPaid) || (float) $metaPaid < 0) {
                        abort_code(422, 'payment.paid_amount_invalid');
                    }
                }
            }
        });

        // P140.02 (TCK-1792) — à l'acquittement, quel que soit le chemin (service, passerelle,
        // création déjà payée), les identités que la quittance imprimera sont figées dans
        // `metadata` ; une seule fois : un second passage à `paid` (remboursement partiel) garde
        // celles du premier.
        static::saving(function ($payment): void {
            if (! $payment->isDirty('status') || $payment->status !== PaymentStatus::Paid) {
                return;
            }
            $metadata = is_array($payment->metadata) ? $payment->metadata : [];
            if (array_key_exists(PrintedIdentity::KEY, $metadata)) {
                return;
            }
            $payment->metadata = $metadata + [PrintedIdentity::KEY => PrintedIdentity::capture($payment->printedIdentityRoles(), $payment->printedIdentityExtraFields())];
        });

        static::updating(function ($payment): void {
            if (! $payment->isDirty('status')) {
                return;
            }

            $original = $payment->getOriginal('status');
            $new = $payment->status;

            $originalEnum = $original instanceof PaymentStatus
                ? $original
                : (is_string($original) ? PaymentStatus::tryFrom($original) : null);
            $newEnum = $new instanceof PaymentStatus
                ? $new
                : (is_string($new) ? PaymentStatus::tryFrom($new) : null);

            if ($originalEnum === null || $newEnum === null) {
                return;
            }

            $matrix = self::paymentTransitionMatrix();
            $allowed = $matrix[$originalEnum->value] ?? [];

            // ADR-0158 — un encaissement saisi par erreur s'annule : la seule sortie de `paid` qui ne soit pas un
            // remboursement, ouverte par les services d'annulation et par eux seuls.
            if ($payment->annulationDEncaissement && $originalEnum === PaymentStatus::Paid
                && in_array($newEnum, [PaymentStatus::Pending, PaymentStatus::Late, PaymentStatus::Cancelled], true)) {
                $payment->annulationDEncaissement = false;

                return;
            }

            if (! in_array($newEnum, $allowed, true)) {
                abort_code(422, 'payment.status_transition_invalid', [
                    'from' => $originalEnum->value,
                    'to' => $newEnum->value,
                ]);
            }
        });
    }

    public function scopePaid(Builder $query): Builder
    {
        return $query->where('status', PaymentStatus::Paid);
    }

    public function scopePending(Builder $query): Builder
    {
        return $query->where('status', PaymentStatus::Pending);
    }

    public function scopePartiallyPaid(Builder $query): Builder
    {
        return $query->where('status', PaymentStatus::PartiallyPaid);
    }

    /**
     * Matches lease-payment rows past their `due_date` and still not paid,
     * OR rows whose status is explicitly `late`. The `due_date` column does
     * not exist on booking_payments, so that branch is applied conditionally.
     */
    public function scopeOverdue(Builder $query): Builder
    {
        $today = now()->toDateString();

        return $query->where(function (Builder $q) use ($today): void {
            $q->where('status', PaymentStatus::Late);

            if ($this->hasDueDateColumn()) {
                $q->orWhere(function (Builder $inner) use ($today): void {
                    $inner->whereIn('status', [
                        PaymentStatus::Pending,
                        PaymentStatus::PartiallyPaid,
                    ])
                        ->whereNotNull('due_date')
                        ->whereDate('due_date', '<', $today);
                });
            }
        });
    }

    /**
     * TCK-1415 (P141.01) — sans les paiements soldés en ligne par une intégration GLOBALE, donc
     * encaissés par la plateforme : leur argent n'arrive pas seul sur le compte de l'agence, il y
     * arrive fondu dans le net du `PlatformPayout`. La lecture de
     * `PlatformPayoutService::isSettledByPlatform()`, en SQL : l'intégration de l'entrée de
     * `metadata.gateway.transactions` qui porte `settled_by`, à défaut celle du checkout courant
     * s'il est celui-là, et une intégration globale (`agency_id` nul, supprimées comprises).
     */
    public function scopeWhereNotSettledByPlatform(Builder $query): Builder
    {
        $metadata = $query->qualifyColumn('metadata');
        $gateway = "({$metadata}->'gateway')";
        $settledBy = "({$gateway}->>'settled_by')";
        $entries = "jsonb_array_elements(CASE WHEN jsonb_typeof({$gateway}->'transactions') = 'array' "
            ."THEN {$gateway}->'transactions' ELSE '[]'::jsonb END) WITH ORDINALITY AS settled_entry(v, n)";
        $entryIntegration = "(SELECT settled_entry.v->>'integration_id' FROM {$entries} "
            ."WHERE settled_entry.v->>'transaction_id' = {$settledBy} ORDER BY settled_entry.n LIMIT 1)";
        $hasEntry = "EXISTS (SELECT 1 FROM {$entries} WHERE settled_entry.v->>'transaction_id' = {$settledBy})";
        $integrationId = "CASE WHEN jsonb_typeof({$gateway}->'settled_by') <> 'string' OR {$settledBy} = '' THEN NULL "
            ."WHEN {$hasEntry} THEN {$entryIntegration} "
            ."WHEN {$gateway}->>'transaction_id' = {$settledBy} THEN {$gateway}->>'integration_id' END";
        $integrations = (new Integration)->getTable();

        return $query->whereRaw(
            "NOT EXISTS (SELECT 1 FROM {$integrations} AS settling_integration "
            ."WHERE settling_integration.agency_id IS NULL AND settling_integration.id::text = ({$integrationId}))",
        );
    }

    protected function hasDueDateColumn(): bool
    {
        $fillable = $this->getFillable();

        return in_array('due_date', $fillable, true);
    }

    /**
     * Effective amount already received for this payment row.
     *
     * - `paid`     → full `amount` (unless overridden by metadata.paid_amount), minus a partial
     *                `refund_amount` (TCK-1214)
     * - `refunded` → `amount - refund_amount` (when `refund_amount` exists)
     * - `partially_paid` → metadata.paid_amount (must be provided)
     * - any other status → metadata.paid_amount (fallback to 0)
     */
    protected function paidAmount(): Attribute
    {
        return Attribute::get(function (): float {
            $status = $this->status;
            $amount = (float) ($this->amount ?? 0);
            $metaPaid = (float) (is_array($this->metadata ?? null)
                ? ($this->metadata['paid_amount'] ?? 0)
                : 0);

            // Allow overpayment to surface honestly (no silent clamp): partial
            // payments at the collector, tips, rounding, currency fees can all
            // cause `metadata.paid_amount > amount` legitimately. `remaining_amount`
            // still floors at 0 so UIs don't go negative.
            if ($status === PaymentStatus::Paid) {
                // TCK-1214 (P76.02) — un remboursement partiel laisse la ligne `paid` : ce qui a été
                // rendu ne compte plus comme reçu, comme pour une ligne `refunded`.
                $refund = (float) ($this->attributes['refund_amount'] ?? 0);

                return max(0.0, ($metaPaid > 0 ? $metaPaid : $amount) - $refund);
            }

            if ($status === PaymentStatus::Refunded) {
                $refund = (float) ($this->attributes['refund_amount'] ?? 0);

                return max(0.0, $amount - $refund);
            }

            return max(0.0, $metaPaid);
        });
    }

    /**
     * Remaining amount owed on this payment row, derived from `amount` and
     * the effective `paid_amount`. Never negative.
     */
    protected function remainingAmount(): Attribute
    {
        return Attribute::get(function (): float {
            $amount = (float) ($this->amount ?? 0);
            $paid = (float) $this->paid_amount;

            return round(max(0.0, $amount - $paid), 2);
        });
    }
}
