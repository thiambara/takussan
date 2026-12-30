<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Bases\Auditable;
use App\Models\Enums\Currency;
use App\Models\Enums\InvoiceKind;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\PaymentMethod;
use App\Models\Enums\PaymentProvider;
use App\Services\Payout\FacturesDuBailleur;
use App\Support\Http\ParametreUnique;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Spatie\QueryBuilder\AllowedFilter;

class Invoice extends AbstractModel
{
    use Auditable, HasFactory, SoftDeletes;

    /** Posé par `InvoiceService::reopen` (ADR-0158), le temps d'une écriture. */
    public bool $remiseAPayer = false;

    protected $fillable = [
        'invoiceable_id', 'invoiceable_type',
        'customer_id', 'issued_by_id', 'agency_id',
        'reference_number', 'status',
        // TCK-594 (ADR-0039 §7) — l'avoir. La séquence (`sequence_year`, `sequence_number`) n'est
        // PAS ici : seul `InvoiceNumberAllocator` l'écrit.
        'kind', 'credited_invoice_id',
        'issue_date', 'due_date', 'paid_at',
        'subtotal', 'tax_rate', 'tax_amount', 'total_amount', 'currency',
        // TCK-285 / D-51 — `PaymentGatewayService::recordInitiation()` les écrit par `fill()`,
        // qui respecte cette liste : hors de `$fillable`, l'identifiant de transaction serait
        // silencieusement ignoré et le webhook ne retrouverait jamais la facture.
        'transaction_id', 'payment_method',
        'notes', 'metadata',
        'last_reminder_sent_at', 'reminders_sent_count',
        'bank_reconciled_at', 'bank_statement_line_id',
    ];

    /** TCK-4098 — ce que la plateforme retient à l'agence ne sort jamais avec la pièce brute : le client ne le lit pas. */
    protected $hidden = ['platform_fee_pct_at_payment', 'platform_fee_cap_at_payment', 'platform_payout_id'];

    /** TCK-594 — le défaut de la colonne, lisible avant le premier `refresh()`. */
    protected $attributes = [
        'kind' => 'invoice',
    ];

    protected $casts = [
        'status' => InvoiceStatus::class,
        'kind' => InvoiceKind::class,
        'currency' => Currency::class,
        'sequence_year' => 'integer',
        'sequence_number' => 'integer',
        'issue_date' => 'date',
        'due_date' => 'date',
        'paid_at' => 'datetime',
        'subtotal' => 'decimal:2',
        'tax_rate' => 'decimal:2',
        'tax_amount' => 'decimal:2',
        'total_amount' => 'decimal:2',
        'metadata' => 'array',
        'last_reminder_sent_at' => 'datetime',
        'reminders_sent_count' => 'integer',
        'bank_reconciled_at' => 'datetime',
        'agency_commission_rate_at_payment' => 'decimal:2',
        'platform_fee_pct_at_payment' => 'decimal:2',
        'platform_fee_cap_at_payment' => 'decimal:2',
        'landlord_payout_amount' => 'decimal:2',
        'landlord_payout_commission_rate' => 'decimal:2',
        'landlord_payout_commission_amount' => 'decimal:2',
    ];

    protected static array $requestFilterable = ['customer_id', 'issued_by_id', 'agency_id', 'status', 'kind', 'credited_invoice_id', 'currency', 'invoiceable_type'];

    protected static array $requestSortable = ['id', 'created_at', 'issue_date', 'due_date', 'total_amount'];

    protected static array $requestLoadable = ['customer', 'issuer', 'agency', 'creditNotes', 'creditedInvoice'];

    protected static array $queryFields = [
        'id', 'customer_id', 'issued_by_id', 'agency_id',
        'invoiceable_id', 'invoiceable_type',
        'reference_number', 'status', 'kind', 'credited_invoice_id', 'sequence_year', 'sequence_number',
        'issue_date', 'due_date', 'paid_at',
        'subtotal', 'tax_rate', 'tax_amount', 'total_amount', 'currency',
        'notes', 'last_reminder_sent_at', 'reminders_sent_count',
        'created_at', 'updated_at',
    ];

    /** P376.01 (TCK-4076) — `filter[as_customer]=1` : les seules factures adressées au lecteur, dont il est le client. */
    protected static function customQueryFilters(): array
    {
        return [
            AllowedFilter::callback('as_customer', function (Builder $q, mixed $value): void {
                if (filter_var(ParametreUnique::valeur($value), FILTER_VALIDATE_BOOL)) {
                    $q->whereHas('customer', fn (Builder $c) => $c->where('user_id', request()->user()?->getKey()));
                }
            }),
        ];
    }

    protected static function booted(): void
    {
        // P355.01, P355.04 — ce que le bailleur en reçoit se marque au règlement, quelle qu'en soit la voie.
        static::saving(fn (self $invoice) => FacturesDuBailleur::marquer($invoice));

        static::updating(function (self $invoice): void {
            if (! $invoice->isDirty('status')) {
                return;
            }

            $original = $invoice->getOriginal('status');
            $originalEnum = $original instanceof InvoiceStatus
                ? $original
                : (is_string($original) ? InvoiceStatus::tryFrom($original) : null);

            $newEnum = $invoice->status instanceof InvoiceStatus
                ? $invoice->status
                : (is_string($invoice->status) ? InvoiceStatus::tryFrom($invoice->status) : null);

            if ($originalEnum === null || $newEnum === null) {
                return;
            }

            // An invoice that has been paid cannot revert to draft/sent/overdue.
            $open = [InvoiceStatus::Draft, InvoiceStatus::Sent, InvoiceStatus::Overdue];
            if ($originalEnum === InvoiceStatus::Paid && in_array($newEnum, $open, true)) {
                // ADR-0158 — sauf si l'agence la remet à payer (`InvoiceService::reopen`).
                if ($invoice->remiseAPayer) {
                    $invoice->remiseAPayer = false;

                    return;
                }
                abort_code(422, 'invoice.status_transition_invalid', [
                    'from' => $originalEnum->value,
                    'to' => $newEnum->value,
                ]);
            }
        });
    }

    public function invoiceable(): MorphTo
    {
        return $this->morphTo();
    }

    /**
     * TCK-835 (P26.05) — ce que la facture imprime en « Désignation » quand elle n'a pas de lignes :
     * l'objet facturé (le bail ou la réservation, avec son bien), à défaut la clé
     * `metadata.designation` posée par le créateur, sinon `null` (le gabarit écrit « Prestation »).
     * L'objet se lit même supprimé : la facture survit à son bail. Texte d'acte, donc en français
     * (TCK-672).
     */
    public function designation(): ?string
    {
        $object = in_array($this->invoiceable_type, [Lease::class, Booking::class], true) && $this->invoiceable_id !== null
            ? $this->invoiceable_type::withTrashed()->with('property:id,title')->find($this->invoiceable_id)
            : null;

        if ($object !== null) {
            $label = $object instanceof Lease
                ? 'Bail '.($object->reference_number ?? 'LS-'.$object->id)
                : 'Réservation '.($object->reference_number ?? 'n° '.$object->id);
            $title = trim((string) ($object->property?->title ?? ''));

            return $title !== '' ? "{$label} — {$title}" : $label;
        }

        $designation = is_array($this->metadata) ? ($this->metadata['designation'] ?? null) : null;

        return is_string($designation) && trim($designation) !== '' ? trim($designation) : null;
    }

    /**
     * P133.02 (TCK-1377) — les lignes saisies à la création (`metadata.lines`, posées par
     * `InvoiceService::create`), au format du gabarit : `label`, `qty`, `unit_price`, `total`.
     * `null` sans lignes : le gabarit imprime alors la désignation.
     *
     * @return list<array{label: string, qty: string, unit_price: string, total: string}>|null
     */
    public function lines(): ?array
    {
        $lines = is_array($this->metadata) ? ($this->metadata['lines'] ?? null) : null;

        return is_array($lines) && $lines !== [] ? array_values($lines) : null;
    }

    /**
     * TCK-3750 (P320.05) — le moyen du paiement EN LIGNE qui a soldé la facture (`gateway.settled_by`), sinon
     * `null`. Jamais `payment_method` : il se pose à l'ouverture du paiement, et un essai abandonné avant un
     * règlement à la main l'y laisse.
     */
    public function paidOnlineBy(): ?PaymentMethod
    {
        $gateway = is_array($this->metadata) && is_array($this->metadata['gateway'] ?? null) ? $this->metadata['gateway'] : [];
        $settledBy = $gateway['settled_by'] ?? null;
        if (! is_string($settledBy)) {
            return null;
        }

        // Un règlement à la main vaut `manual`, qui n'est la transaction d'aucun checkout.
        foreach ([...(is_array($gateway['transactions'] ?? null) ? $gateway['transactions'] : []), $gateway] as $checkout) {
            if (is_array($checkout) && ($checkout['transaction_id'] ?? null) === $settledBy && is_string($checkout['provider'] ?? null)) {
                return PaymentProvider::tryFrom($checkout['provider'])?->paymentMethod();
            }
        }

        return null;
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function issuer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'issued_by_id');
    }

    public function agency(): BelongsTo
    {
        return $this->belongsTo(Agency::class);
    }

    /** TCK-594 — l'avoir qui annule cette facture (une facture émise ne s'annule que par lui). */
    public function creditNotes(): HasMany
    {
        return $this->hasMany(self::class, 'credited_invoice_id');
    }

    /** TCK-594 — pour un avoir, la facture qu'il annule. */
    public function creditedInvoice(): BelongsTo
    {
        return $this->belongsTo(self::class, 'credited_invoice_id');
    }

    public function bankStatementLine(): BelongsTo
    {
        return $this->belongsTo(BankStatementLine::class, 'bank_statement_line_id');
    }

    /**
     * TCK-724 (P25.04) — les statuts d'une facture qui attend, ou a reçu, un encaissement. Un
     * brouillon, une facture annulée ou nulle n'en attend aucun : ni le matcher, ni la recherche
     * manuelle ne les proposent, et `ReconciliationManager::confirmMatch()` les refuse.
     *
     * @var list<InvoiceStatus>
     */
    public const RECONCILABLE_STATUSES = [InvoiceStatus::Sent, InvoiceStatus::Overdue, InvoiceStatus::Paid];

    public function scopeReconcilable(Builder $query): Builder
    {
        return $query->whereIn('status', self::RECONCILABLE_STATUSES);
    }

    public function scopeWhereNotReconciled(Builder $query): Builder
    {
        return $query->whereNull('bank_reconciled_at');
    }

    /**
     * TCK-1417 (P141.04) — ce qui attend un crédit du relevé de l'agence : le scope que partagent
     * le matcher (`ReconciliationMatcher`) et la recherche manuelle (`PaymentSearchService`).
     *
     * Les seules factures encaissables (TCK-724), sans celles que la plateforme a encaissées (TCK-4098) : leur argent arrive
     * fondu dans le net de son reversement, comme celui d'un loyer payé en ligne (TCK-1415).
     */
    public function scopeAwaitingBankCredit(Builder $query, int $agencyId): Builder
    {
        return FacturesDuBailleur::horsPlateforme($query->whereNotReconciled()
            ->where($query->qualifyColumn('agency_id'), $agencyId)
            ->reconcilable());
    }
}
