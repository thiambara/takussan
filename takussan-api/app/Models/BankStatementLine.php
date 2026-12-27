<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Bases\Auditable;
use App\Models\Contracts\HasAuditAgency;
use App\Models\Enums\BankStatementLineDirection;
use App\Models\Enums\BankStatementLineMatchStatus;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class BankStatementLine extends AbstractModel implements HasAuditAgency
{
    use Auditable, HasFactory;

    protected $fillable = [
        'bank_statement_id', 'posted_at', 'amount', 'direction', 'currency',
        'label', 'reference', 'counterparty', 'raw_payload', 'duplicate_of_line_id',
        'match_status', 'matched_payment_type', 'matched_payment_id', 'matched_part',
        'match_confidence', 'confirmed_at', 'confirmed_by',
    ];

    protected $casts = [
        'match_status' => BankStatementLineMatchStatus::class,
        'direction' => BankStatementLineDirection::class,
        'posted_at' => 'date',
        'amount' => 'decimal:2',
        'raw_payload' => 'array',
        'confirmed_at' => 'datetime',
    ];

    protected static array $requestFilterable = ['match_status', 'direction'];

    protected static array $requestRangeFilters = ['amount', 'posted_at'];

    // TCK-1294 (P118.01) — l'écran des lignes envoie `sort=posted_at` : sans liste blanche, spatie
    // refusait la requête en 400.
    protected static array $requestSortable = ['id', 'posted_at', 'amount'];

    protected static array $requestSearchFields = ['label', 'reference', 'counterparty'];

    protected static array $queryFields = [
        'id', 'bank_statement_id', 'posted_at', 'amount', 'direction', 'currency',
        'label', 'reference', 'counterparty', 'duplicate_of_line_id', 'match_status',
        'matched_payment_type', 'matched_payment_id', 'matched_part', 'match_confidence',
        'confirmed_at', 'confirmed_by', 'created_at',
    ];

    public function statement(): BelongsTo
    {
        return $this->belongsTo(BankStatement::class, 'bank_statement_id');
    }

    public function matchedPayment(): MorphTo
    {
        // TCK-1522 (P110.02) — nommée comme sa méthode : `morphTo('matched_payment')` rangeait la
        // relation chargée d'avance sous `matched_payment`, et `load('matchedPayment')` la laissait nulle.
        return $this->morphTo(__FUNCTION__, 'matched_payment_type', 'matched_payment_id');
    }

    public function confirmedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'confirmed_by');
    }

    /**
     * TCK-4096 (P396.04) — les lignes proposées sur ce paiement entier, et leur confiance : ce que
     * {@see self::libererLesPropositionsSur()} va effacer.
     *
     * @return list<array{id: int, confidence: int|null}>
     */
    public static function propositionsSur(Model $payment): array
    {
        return self::query()
            ->where('match_status', BankStatementLineMatchStatus::Suggested)
            ->where('matched_payment_type', $payment::class)
            ->where('matched_payment_id', $payment->getKey())
            ->whereNull('matched_part')
            ->orderBy('id')
            ->get(['id', 'match_confidence'])
            ->map(fn (self $line): array => ['id' => (int) $line->id, 'confidence' => $line->match_confidence])
            ->all();
    }

    /**
     * TCK-4096 — l'inverse : les lignes reprennent leur proposition. Une ligne prise ailleurs depuis (proposée, confirmée ou
     * ignorée) ne bouge pas. L'appelant tient le verrou du paiement.
     *
     * @param  list<array{id: int, confidence: int|null}>  $lignes
     */
    public static function rendreLesPropositions(Model $payment, array $lignes): void
    {
        foreach ($lignes as $ligne) {
            self::query()->unmatched()->whereKey($ligne['id'])->update([
                'match_status' => BankStatementLineMatchStatus::Suggested,
                'matched_payment_type' => $payment::class,
                'matched_payment_id' => $payment->getKey(),
                'match_confidence' => $ligne['confidence'],
            ]);
        }
    }

    /**
     * Les lignes proposées sur ce paiement (ou sur cette part) repassent `unmatched` : il est rapproché ailleurs
     * (TCK-1919), ignoré (TCK-3198), ou c'est une facture annulée (TCK-3461). Une ligne confirmée ne bouge pas.
     * L'appelant tient déjà le verrou du paiement (l'ordre des verrous de `ReconciliationManager`).
     */
    public static function libererLesPropositionsSur(Model $payment, ?string $part = null): void
    {
        self::query()
            ->where('match_status', BankStatementLineMatchStatus::Suggested)
            ->where('matched_payment_type', $payment::class)
            ->where('matched_payment_id', $payment->getKey())
            // TCK-2793 — la même part seulement : la pénalité payée seule d'une échéance a sa propre ligne.
            ->when($part === null, fn (Builder $q) => $q->whereNull('matched_part'), fn (Builder $q) => $q->where('matched_part', $part))
            ->update([
                'match_status' => BankStatementLineMatchStatus::Unmatched,
                'matched_payment_type' => null,
                'matched_payment_id' => null,
                'matched_part' => null,
                'match_confidence' => null,
            ]);
    }

    public function scopeUnmatched(Builder $query): Builder
    {
        return $query->where('match_status', BankStatementLineMatchStatus::Unmatched);
    }

    public function scopeSuggested(Builder $query): Builder
    {
        return $query->where('match_status', BankStatementLineMatchStatus::Suggested);
    }

    public function scopeConfirmed(Builder $query): Builder
    {
        return $query->where('match_status', BankStatementLineMatchStatus::Confirmed);
    }

    public function scopeIgnored(Builder $query): Builder
    {
        return $query->where('match_status', BankStatementLineMatchStatus::Ignored);
    }

    public function scopeReadyToConfirm(Builder $query, int $minConfidence = 60): Builder
    {
        return $query->where('match_status', BankStatementLineMatchStatus::Suggested)
            ->where('match_confidence', '>=', $minConfidence);
    }

    /** TCK-601 (ADR-0044 §3) — l'agence d'une activité sur cette ligne est celle du relevé. */
    public function auditAgencyId(): ?int
    {
        $agencyId = $this->statement()->value('agency_id');

        return $agencyId !== null ? (int) $agencyId : null;
    }
}
