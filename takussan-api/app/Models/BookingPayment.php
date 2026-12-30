<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Bases\Auditable;
use App\Models\Concerns\HasPaymentAttributes;
use App\Models\Contracts\HasAuditAgency;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\PaymentStatus;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Spatie\Activitylog\Support\LogOptions;

class BookingPayment extends AbstractModel implements HasAuditAgency
{
    use Auditable, HasFactory, HasPaymentAttributes, SoftDeletes;

    /**
     * Override Auditable to exclude `transaction_id` (third-party provider
     * reference, potentially PII/secret) from the activity log.
     */
    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()
            ->logOnly([
                'booking_id', 'payer_id', 'collector_id',
                'reference_number', 'receipt_number',
                'amount', 'currency', 'payment_method', 'payment_type', 'status',
                'refund_amount', 'refund_reason', 'paid_at',
            ])
            ->logOnlyDirty()
            ->dontLogIfAttributesChangedOnly(['transaction_id', 'notes', 'metadata', 'updated_at'])
            ->dontLogEmptyChanges()
            ->useLogName(class_basename(static::class));
    }

    protected $fillable = [
        'booking_id', 'payer_id', 'collector_id',
        'reference_number', 'receipt_number',
        'amount', 'currency', 'payment_method', 'payment_type', 'status',
        'refund_amount', 'refund_reason', 'paid_at', 'transaction_id', 'notes', 'metadata',
        'bank_reconciled_at', 'bank_statement_line_id',
        'platform_fee_pct_at_payment', 'platform_fee_cap_at_payment', 'platform_payout_id',
    ];

    /**
     * P283.02 — la commission de l'agence ne sort jamais avec la pièce brute (export du droit d'accès) :
     * le locataire ne lit pas non plus celle de son bail. Écrits par `PaymentPlatformFeeObserver` seul.
     */
    protected $hidden = ['agency_commission_rate_at_payment'];

    protected $casts = [
        'payment_type' => BookingPaymentType::class,
        'refund_amount' => 'decimal:2',
        'metadata' => 'array',
        'bank_reconciled_at' => 'datetime',
        'platform_fee_pct_at_payment' => 'decimal:2',
        'platform_fee_cap_at_payment' => 'decimal:2',
        'agency_commission_rate_at_payment' => 'decimal:2',
        // P351.01 (ADR-0159) — le bailleur a reçu la somme lui-même. Écrit par `BookingPaymentService` seul.
        'received_by_landlord' => 'boolean',
    ];

    /**
     * P140.02 (TCK-1792) — les identités que le reçu imprime (`PaymentReceiptPdf`), lues aux
     * mêmes sources, suppressions douces comprises.
     *
     * @return array<string, Model|null>
     */
    public function printedIdentityRoles(): array
    {
        $booking = Booking::withTrashed()->with([
            'property' => fn ($q) => $q->withTrashed(),
            'property.address',
            'customer' => fn ($q) => $q->withTrashed(),
            'agency',
        ])->find($this->booking_id);

        return ['customer' => $booking?->customer, 'property' => $booking?->property, 'agency' => $booking?->agency];
    }

    /**
     * TCK-2718 — le reçu de réservation n'imprime que les champs communs : rien de plus n'est figé.
     *
     * @return array<string, list<string>>
     */
    public function printedIdentityExtraFields(): array
    {
        return [];
    }

    public function booking(): BelongsTo
    {
        return $this->belongsTo(Booking::class);
    }

    public function payer(): BelongsTo
    {
        return $this->belongsTo(Customer::class, 'payer_id');
    }

    public function collector(): BelongsTo
    {
        return $this->belongsTo(User::class, 'collector_id');
    }

    public function payouts(): BelongsToMany
    {
        return $this->belongsToMany(Payout::class, 'payout_booking_payment');
    }

    public function bankStatementLine(): BelongsTo
    {
        return $this->belongsTo(BankStatementLine::class, 'bank_statement_line_id');
    }

    public function scopeWhereNotReconciled(Builder $query): Builder
    {
        return $query->whereNull('bank_reconciled_at');
    }

    /**
     * TCK-1417 (P141.04) — ce qui attend un crédit du relevé de l'agence : le scope que partagent
     * le matcher (`ReconciliationMatcher`) et la recherche manuelle (`PaymentSearchService`).
     *
     * L'agence d'un acompte est celle de la réservation (`bookings.agency_id`), comme pour la
     * clôture de la plateforme et l'audit (`auditAgencyId`) ; un acompte encaissé par la
     * plateforme en est écarté (TCK-1415).
     */
    public function scopeAwaitingBankCredit(Builder $query, int $agencyId): Builder
    {
        // TCK-3198 — un paiement ignoré n'aura pas de ligne de banque : ni proposé, ni trouvé par la recherche.
        return ReconciliationIgnoredPayment::without($query)->whereNotReconciled()
            // P352.04 — annulé, il n'attend aucun crédit : celui qui arrive est son doublon.
            ->where($query->qualifyColumn('status'), '!=', PaymentStatus::Cancelled->value)
            ->whereHas('booking', fn (Builder $q) => $q->where('agency_id', $agencyId))
            // P351.01 (ADR-0159, point 2) — reçu par le bailleur, il n'arrive pas sur le compte de l'agence.
            ->where($query->qualifyColumn('received_by_landlord'), false)
            ->whereNotSettledByPlatform();
    }

    /** TCK-601 (ADR-0044 §3) — l'agence d'une activité sur cette ligne est celle de la réservation. */
    public function auditAgencyId(): ?int
    {
        $agencyId = $this->booking()->value('agency_id');

        return $agencyId !== null ? (int) $agencyId : null;
    }
}
