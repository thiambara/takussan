<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Bases\Auditable;
use App\Models\Enums\Currency;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PaymentMethod;
use App\Models\Enums\PayoutNature;
use App\Models\Enums\PayoutStatus;
use App\Services\Payout\GestesDuReversement;
use App\Support\Query\InclusionLueParLeControleur;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\AllowedInclude;

class Payout extends AbstractModel
{
    use Auditable, HasFactory, SoftDeletes;

    /**
     * TCK-594 (ADR-0039 §2) — `landlord_id` est l'UTILISATEUR bénéficiaire pour `payee_role`
     * `landlord` et `service_provider` (le prestataire) ; pour `tenant`, il désigne le bailleur du
     * bail, le locataire étant un `Customer`. Le nom est historique.
     */
    protected $fillable = [
        'lease_id', 'booking_id', 'service_provider_bill_id', 'agency_id', 'landlord_id', 'payee_role',
        'issued_by_id', 'approved_by_id', 'approved_at', 'processed_by_id',
        'reference_number', 'status',
        'period_start', 'period_end',
        'gross_amount', 'commission_amount', 'fees_amount', 'net_amount',
        'currency', 'payment_method', 'payout_method_id', 'transaction_id',
        'scheduled_at', 'processed_at', 'failed_reason', 'notes', 'metadata',
        // TCK-593 — rapprochement bancaire (un débit du relevé).
        'bank_reconciled_at', 'bank_statement_line_id',
        // TCK-2052 (ADR-0039, amendement du 2026-10-23, point 8) — le payable d'un remboursement
        // déjà sorti : la marque et le lien du `Payout` « constaté ».
        'refunded_payment_type', 'refunded_payment_id',
        // TCK-2151 (ADR-0039, amendement du 2026-10-24) — la reprise imputée à ce reversement.
        'clawback_amount', 'credit_amount',
        // TCK-2909 — acompte, solde, restitution… écrite à la création ({@see PayoutNature}).
        'nature',
    ];

    /** TCK-594 — le défaut de la colonne, lisible avant le premier `refresh()`. */
    protected $attributes = [
        'payee_role' => 'landlord',
    ];

    protected $casts = [
        'status' => PayoutStatus::class,
        'payee_role' => PayeeRole::class,
        // TCK-2909
        'nature' => PayoutNature::class,
        'currency' => Currency::class,
        'payment_method' => PaymentMethod::class,
        'period_start' => 'date',
        'period_end' => 'date',
        'gross_amount' => 'decimal:2',
        'commission_amount' => 'decimal:2',
        'fees_amount' => 'decimal:2',
        'clawback_amount' => 'decimal:2',
        'credit_amount' => 'decimal:2',
        'net_amount' => 'decimal:2',
        'scheduled_at' => 'datetime',
        'processed_at' => 'datetime',
        'approved_at' => 'datetime',
        'metadata' => 'array',
        'bank_reconciled_at' => 'datetime',
    ];

    protected static array $requestFilterable = ['lease_id', 'booking_id', 'agency_id', 'landlord_id', 'payee_role', 'issued_by_id', 'approved_by_id', 'service_provider_bill_id', 'status', 'currency', 'payment_method'];

    protected static array $requestSortable = ['id', 'created_at', 'period_start', 'period_end', 'net_amount', 'scheduled_at', 'processed_at'];

    // TCK-807 (P21.05) — seul `issuer` est émis par `PayoutResource`. `RequestLoadableEmittedTest` le garde.
    protected static array $requestLoadable = ['issuer'];

    /**
     * P257.11 (TCK-3209, ADR-0139 § 5) — `include=abilities` : les gestes du lecteur sur chaque ligne, jugés
     * par le contrôleur pour toute la page ({@see GestesDuReversement::pourLaPage()}).
     *
     * @return array<int, AllowedInclude>
     */
    protected static function getAllowedQueryIncludes(): array
    {
        return [...parent::getAllowedQueryIncludes(), AllowedInclude::custom('abilities', new InclusionLueParLeControleur)];
    }

    protected static array $requestRangeFilters = ['net_amount', 'gross_amount'];

    /**
     * TCK-1804 (P162.07) — `filter[upcoming]=1` : les reversements encore à venir, selon
     * {@see PayoutStatus::upcoming()}, plutôt qu'une liste de statuts recopiée par le front. Toute
     * autre valeur : aucun filtre.
     *
     * @return array<int, AllowedFilter>
     */
    protected static function customQueryFilters(): array
    {
        return [
            AllowedFilter::callback('upcoming', function (Builder $query, mixed $value): void {
                if (filter_var($value, FILTER_VALIDATE_BOOLEAN)) {
                    $query->whereIn('status', array_map(fn (PayoutStatus $s) => $s->value, PayoutStatus::upcoming()));
                }
            }),
        ];
    }

    protected static array $queryFields = [
        'id', 'lease_id', 'booking_id', 'service_provider_bill_id', 'agency_id', 'landlord_id', 'payee_role',
        'issued_by_id', 'approved_by_id', 'approved_at', 'processed_by_id',
        'reference_number', 'status', 'period_start', 'period_end',
        'gross_amount', 'commission_amount', 'fees_amount', 'net_amount', 'currency',
        'payment_method', 'payout_method_id', 'transaction_id', 'scheduled_at', 'processed_at',
        'failed_reason', 'notes', 'created_at', 'updated_at',
        'refunded_payment_type', 'refunded_payment_id',
        // TCK-2909
        'nature',
    ];

    protected static function booted(): void
    {
        // TCK-2909 — la nature que les colonnes du reversement disent d'elles-mêmes, quand l'appelant
        // n'en a pas écrit : remboursement constaté, restitution au locataire, facture de prestataire.
        // Celle d'un reversement au bailleur (acompte ou solde) est écrite par `PayoutService`.
        static::creating(function (self $payout): void {
            if ($payout->nature !== null) {
                return;
            }
            $payout->nature = match (true) {
                $payout->refunded_payment_id !== null => PayoutNature::Refund,
                $payout->payee_role === PayeeRole::Tenant => PayoutNature::DepositRefund,
                $payout->payee_role === PayeeRole::ServiceProvider => PayoutNature::ProviderBill,
                default => null,
            };
        });

        static::updating(function (self $payout): void {
            if (! $payout->isDirty('status')) {
                return;
            }

            $original = $payout->getOriginal('status');
            $originalEnum = $original instanceof PayoutStatus
                ? $original
                : (is_string($original) ? PayoutStatus::tryFrom($original) : null);

            $newEnum = $payout->status instanceof PayoutStatus
                ? $payout->status
                : (is_string($payout->status) ? PayoutStatus::tryFrom($payout->status) : null);

            if ($originalEnum === null || $newEnum === null) {
                return;
            }

            // VERIF-594 M-5 — on ne sort JAMAIS de `completed` : ni vers un état ouvert, ni vers
            // `failed` ou `cancelled`, qui détacheraient les pièces d'un argent déjà parti. C'est la
            // garde de dernier recours, quel que soit le chemin d'écriture.
            if ($originalEnum === PayoutStatus::Completed && $newEnum !== PayoutStatus::Completed) {
                abort_code(422, 'payout.status_transition_invalid', [
                    'from' => $originalEnum->value,
                    'to' => $newEnum->value,
                ]);
            }
        });
    }

    /**
     * TCK-2052 (ADR-0039, amendement du 2026-10-23) — le `LeasePayment` ou le `BookingPayment` dont
     * ce `Payout` constate le remboursement déjà sorti. Nul pour tout autre `Payout`, caution rendue
     * comprise.
     */
    public function refundedPayment(): MorphTo
    {
        return $this->morphTo(__FUNCTION__, 'refunded_payment_type', 'refunded_payment_id');
    }

    /** TCK-2052 — un `Payout` constaté est exactement un `Payout` qui désigne un payable remboursé. */
    public function isObservedRefund(): bool
    {
        return $this->refunded_payment_id !== null;
    }

    /** TCK-2052 — le type du payable remboursé, sous la forme courte des réponses (`booking_payment`). */
    public function refundedPaymentTypeKey(): ?string
    {
        return match ($this->refunded_payment_type) {
            null => null,
            BookingPayment::class => 'booking_payment',
            LeasePayment::class => 'lease_payment',
            Invoice::class => 'invoice',
            default => $this->refunded_payment_type,
        };
    }

    public function lease(): BelongsTo
    {
        return $this->belongsTo(Lease::class);
    }

    public function booking(): BelongsTo
    {
        return $this->belongsTo(Booking::class);
    }

    public function agency(): BelongsTo
    {
        return $this->belongsTo(Agency::class);
    }

    public function landlord(): BelongsTo
    {
        return $this->belongsTo(User::class, 'landlord_id');
    }

    public function issuer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'issued_by_id');
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by_id');
    }

    public function processor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'processed_by_id');
    }

    public function payoutMethod(): BelongsTo
    {
        return $this->belongsTo(PayoutMethod::class)->withTrashed();
    }

    public function serviceProviderBill(): BelongsTo
    {
        return $this->belongsTo(ServiceProviderBill::class);
    }

    /** Les factures d'intervention retenues en FRAIS de ce reversement au bailleur. */
    public function imputedBills(): HasMany
    {
        return $this->hasMany(ServiceProviderBill::class, 'imputed_payout_id');
    }

    /**
     * TCK-594 (ADR-0039 §4) — l'utilisateur qui reçoit l'argent, quand il en existe un : il ne tient
     * aucun des trois gestes. Le locataire d'une caution rendue est un `Customer`, rattaché ou non à
     * un compte.
     */
    public function beneficiaryUserId(): ?int
    {
        if ($this->payee_role === PayeeRole::Tenant) {
            $userId = $this->lease?->tenant?->user_id;

            return $userId !== null ? (int) $userId : null;
        }

        return $this->landlord_id !== null ? (int) $this->landlord_id : null;
    }

    public function leasePayments(): BelongsToMany
    {
        return $this->belongsToMany(LeasePayment::class, 'payout_lease_payment');
    }

    public function bookingPayments(): BelongsToMany
    {
        return $this->belongsToMany(BookingPayment::class, 'payout_booking_payment');
    }
}
