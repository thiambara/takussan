<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Enums\IgnoredPaymentReason;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Database\Query\Builder as QueryBuilder;

/**
 * TCK-2932 — un paiement sorti du « reste à rapprocher » : il n'aura jamais de ligne de banque.
 *
 * Rien d'autre ne change : la ligne ne touche ni le paiement (statut, montant, `bank_reconciled_at`),
 * ni une quittance, ni un reversement. `ReconciliationOverviewService::paidInPeriod()` la lit pour
 * classer le paiement `ignored` au lieu de `to_reconcile`. Défaire le geste supprime la ligne ; les
 * deux gestes sont journalisés sur le paiement (`payment_ignored`, `payment_unignored`).
 *
 * `payable_type` porte la classe du paiement, comme `bank_statement_lines.matched_payment_type`.
 */
class ReconciliationIgnoredPayment extends AbstractModel
{
    protected $fillable = ['agency_id', 'payable_type', 'payable_id', 'reason', 'note', 'ignored_by_id', 'released_lines'];

    protected $casts = [
        'reason' => IgnoredPaymentReason::class,
        // TCK-4096 — les lignes de banque que le geste a libérées : `[{id, confidence}]`.
        'released_lines' => 'array',
    ];

    public function agency(): BelongsTo
    {
        return $this->belongsTo(Agency::class);
    }

    /** TCK-3198 (P258.08) — ce paiement est-il ignoré ? Il ne se rapproche alors plus. */
    public static function covers(Model $payment): bool
    {
        return self::query()->where('payable_type', $payment::class)->where('payable_id', $payment->getKey())->exists();
    }

    /**
     * TCK-3198 — les paiements de la requête, sans ceux qu'on a ignorés.
     *
     * @template TModel of Model
     *
     * @param  Builder<TModel>  $payments
     * @return Builder<TModel>
     */
    public static function without(Builder $payments): Builder
    {
        return $payments->whereNotExists(fn (QueryBuilder $q) => $q->from('reconciliation_ignored_payments')
            ->where('payable_type', $payments->getModel()::class)
            ->whereColumn('payable_id', $payments->qualifyColumn('id')));
    }

    public function payable(): MorphTo
    {
        return $this->morphTo();
    }

    public function ignoredBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'ignored_by_id');
    }
}
