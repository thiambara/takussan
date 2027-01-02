<?php

namespace App\Models;

use App\Http\Filters\AsLandlordFilter;
use App\Listeners\Lease\CreateTenantOnboardingChecklist;
use App\Models\Bases\AbstractModel;
use App\Models\Bases\Auditable;
use App\Models\Enums\Currency;
use App\Models\Enums\EntryMonthBilling;
use App\Models\Enums\InvoiceKind;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PaymentFrequency;
use App\Models\Enums\PropertyStatus;
use App\Services\Lease\LeaseAttention;
use App\Services\Lease\LeaseRenewalService;
use App\Services\Lease\LeaseSearch;
use App\Services\Lecture\BauxLisibles;
use App\Services\Media\PrivateMediaAccess;
use App\Services\Property\Occupation;
use App\Sorts\LeaseAttentionSort;
use App\Sorts\LeaseStatusRankSort;
use App\Support\Http\ParametreUnique;
use App\Support\Query\InclusionLueParLeControleur;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use RuntimeException;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\AllowedInclude;
use Spatie\QueryBuilder\AllowedSort;
use Throwable;

class Lease extends AbstractModel implements HasMedia
{
    use Auditable, HasFactory, InteractsWithMedia, SoftDeletes;

    /**
     * P162.02 (TCK-1714) — les baux EN COURS : `active`, et `terminating`, dont le loyer reste dû
     * jusqu'à la date d'effet du préavis (`LeaseStatus`). Une seule définition, qui comprend les
     * ventes : « locataire » et « baux actifs » se lisent par {@see self::scopeLocationsEnCours()}.
     */
    public const ONGOING_STATUSES = [LeaseStatus::Active->value, LeaseStatus::Terminating->value];

    /**
     * P162.03 (TCK-1716) — les baux OUVERTS : en cours, ou en attente de signature. Une fiche
     * client, un garant ou un compte qu'un tel bail porte ne se suppriment pas. Il y en avait trois
     * définitions, dont deux oubliaient le préavis, où le loyer reste dû.
     */
    public const OPEN_STATUSES = [...self::ONGOING_STATUSES, LeaseStatus::PendingSignature->value];

    /** TCK-2642 — `attention[]`, posé pour une page par `LeaseAttention::attach()` ; `null` : non demandé. */
    private ?array $attention = null;

    /** TCK-2642 — `next_due`, `overdue_count`, `overdue_amount`, posés par `LeaseDueSummary` ; `null` : non demandés. */
    private ?array $dueSummary = null;

    protected $fillable = [
        'property_id', 'landlord_id', 'tenant_id', 'agency_id', 'held_by_agency',
        'booking_id', 'renewed_from_lease_id', 'guarantor_id',
        // TCK-595 (ADR-0049 §1) — le négociateur, personnel de l'agence du bien.
        'agent_id',
        'reference_number', 'type', 'status',
        'start_date', 'end_date', 'renewal_date',
        'monthly_rent', 'sale_price', 'currency',
        // TCK-2679 (ADR-0042, amendement du 2026-11-10) — les charges, terme imprimé au contrat et
        // appelées par l'échéancier à côté du loyer. Nulles sur un bail antérieur.
        'monthly_charges',
        'deposit_amount', 'deposit_refunded_amount', 'deposit_refunded_at', 'deposit_refund_reason',
        'commission_amount', 'commission_rate',
        'payment_frequency', 'payment_day', 'entry_month_billing',
        'late_fee_percent', 'late_fee_grace_days',
        // VERIF-596 passe 2 (N1) — figés quand le contrat l'est ; nuls, le réglage global s'applique.
        'early_termination_penalty_months', 'rent_review_max_pct',
        'terms', 'special_conditions',
        'signed_at', 'terminated_at', 'termination_reason', 'terminated_by_id', 'metadata',
        // TCK-265 — set by SendTenantWelcomeNotification once the welcome
        // email + in-app notification have been sent for this lease.
        'tenant_welcomed_at',
        // TCK-090 — early-termination workflow.
        'early_termination_requested_at', 'early_termination_requested_by',
        'early_termination_effective_date', 'early_termination_penalty_amount',
        'early_termination_reason', 'notice_period_days', 'early_termination_invoice_id',
    ];

    /** TCK-3982 — la réponse du bien (« gardé par l'agence »), que le bail né de lui porte. */
    protected $attributes = ['held_by_agency' => false];

    protected $casts = [
        'held_by_agency' => 'boolean',
        'unbilled_months' => 'array',
        'type' => LeaseType::class,
        'status' => LeaseStatus::class,
        'currency' => Currency::class,
        'payment_frequency' => PaymentFrequency::class,
        'entry_month_billing' => EntryMonthBilling::class,
        'monthly_rent' => 'decimal:2',
        'monthly_charges' => 'decimal:2',
        'sale_price' => 'decimal:2',
        'deposit_amount' => 'decimal:2',
        'deposit_refunded_amount' => 'decimal:2',
        // P351.02 (ADR-0159, point 4) — ce que garde le bailleur qui détenait la caution. Écrit par `DepositRefundService` seul.
        'deposit_retained_amount' => 'decimal:2',
        'activated_by_landlord' => 'boolean',
        'deposit_refunded_at' => 'datetime',
        'commission_amount' => 'decimal:2',
        'commission_rate' => 'decimal:2',
        'late_fee_percent' => 'decimal:2',
        'early_termination_penalty_months' => 'integer',
        'rent_review_max_pct' => 'decimal:2',
        'late_fee_grace_days' => 'integer',
        'start_date' => 'date',
        'end_date' => 'date',
        'renewal_date' => 'date',
        'signed_at' => 'datetime',
        'tenant_welcomed_at' => 'datetime',
        'terminated_at' => 'datetime',
        // TCK-090
        'early_termination_requested_at' => 'datetime',
        'early_termination_penalty_waived_at' => 'datetime',
        'early_termination_effective_date' => 'date',
        'early_termination_penalty_amount' => 'decimal:2',
        'notice_period_days' => 'integer',
        'metadata' => 'array',
        // TCK-596 §4B (ADR-0042).
        'signature_requested_at' => 'datetime',
        // ADR-0152 (TCK-3756) — ce que l'agence a déclaré réglé avant Takussan ; écrites par `RepriseDuBail` seul.
        'rent_settled_until' => 'date',
        'deposit_settled' => 'boolean',
        'arrears_rent' => 'decimal:2',
        'settlement_declared_at' => 'datetime',
    ];

    // TCK-1067 (P60.03) — `id` : la lecture légère d'un bail passe par la liste filtrée par id, avec ses
    // `fields[leases]` ; un `show` rend la ressource de détail entière.
    protected static array $requestFilterable = ['id', 'property_id', 'landlord_id', 'tenant_id', 'agency_id', 'agent_id', 'type', 'status', 'currency', 'payment_frequency', 'renewed_from_lease_id'];

    protected static array $requestSortable = ['id', 'created_at', 'start_date', 'end_date', 'monthly_rent'];

    // TCK-807 (P21.05) — seules les relations que `LeaseResource` émet : un `include=` accepté puis
    // absent de la réponse se lit comme une relation vide. `RequestLoadableEmittedTest` le garde.
    // TCK-2642 — `landlord` et `agent` : les parties nommées, par une projection fixe (`LeaseResource`).
    protected static array $requestLoadable = ['property', 'tenant', 'renewedFrom', 'renewals', 'landlord', 'agent'];

    protected static array $requestCountable = ['payments', 'maintenanceRequests', 'documents', 'renewals'];

    protected static array $requestRangeFilters = ['monthly_rent'];

    protected static array $queryFields = [
        'id', 'property_id', 'landlord_id', 'tenant_id', 'agency_id', 'agent_id',
        'booking_id', 'guarantor_id', 'renewed_from_lease_id',
        'reference_number', 'type', 'status',
        'start_date', 'end_date', 'renewal_date',
        'monthly_rent', 'monthly_charges', 'sale_price', 'currency',
        'deposit_amount', 'deposit_refunded_amount', 'deposit_refunded_at', 'deposit_refund_reason',
        'commission_amount', 'commission_rate',
        'payment_frequency', 'payment_day', 'entry_month_billing',
        'late_fee_percent', 'late_fee_grace_days',
        // VERIF-596 passe 2 (N1) — figés quand le contrat l'est ; nuls, le réglage global s'applique.
        'early_termination_penalty_months', 'rent_review_max_pct',
        'terms', 'special_conditions',
        'signed_at', 'terminated_at', 'termination_reason',
        // TCK-3766 — la modale de bienvenue du locataire se tait pour un bail repris.
        'rent_settled_until',
        'created_at', 'updated_at',
        // TCK-090 — exposed so the frontend banner can read the workflow
        // state without a second round-trip (effective_date countdown,
        // penalty amount, invoice link).
        'early_termination_requested_at', 'early_termination_requested_by',
        'early_termination_effective_date', 'early_termination_penalty_amount',
        'early_termination_reason', 'notice_period_days', 'early_termination_invoice_id',
    ];

    /**
     * TCK-2637 — les baux que `$user` peut lire, en requête : un raccourci de
     * {@see BauxLisibles::restreindre()} (TCK-3006, ADR-0138), la face SQL de `LeasePolicy::view`.
     * Lu par la liste des baux, l'occupation des biens (bloc `tenant`, filtres `tenant` et
     * `rent_late`, tri `retard`) et la messagerie.
     *
     * @param  Builder<Lease>  $query
     * @return Builder<Lease>
     */
    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        return BauxLisibles::restreindre($query, $user);
    }

    /**
     * TCK-2642 — deux inclusions calculées, lues par le contrôleur pour toute la page, et non des
     * relations : `include=attention` (`attention[]`, {@see LeaseAttention::attach()}) et
     * `include=due_summary` (`next_due`, `overdue_count`, `overdue_amount`). Ni l'une ni l'autre
     * n'est un champ de `fields[leases]` (ADR-0021).
     *
     * @return array<int, AllowedInclude>
     */
    protected static function getAllowedQueryIncludes(): array
    {
        return [
            ...parent::getAllowedQueryIncludes(),
            AllowedInclude::custom('attention', new InclusionLueParLeControleur),
            AllowedInclude::custom('due_summary', new InclusionLueParLeControleur),
        ];
    }

    /**
     * TCK-2642 — la file « À traiter » et la recherche :
     *
     * - `filter[a_traiter]=1` : au moins un motif ({@see LeaseAttention}) ;
     * - `filter[motif]=<motif>` : ce motif (autre valeur : 422) ;
     * - `filter[onboarding_pending]=1` : l'entrée en attente, la règle de
     *   `GET /api/agencies/{agency}/tenant-onboarding-pending` (personnel de l'agence seulement) ;
     * - `filter[search]` : {@see LeaseSearch}.
     *
     * @return array<int, AllowedFilter>
     */
    protected static function customQueryFilters(): array
    {
        $flag = function (string $name, mixed $value): bool {
            $flag = ParametreUnique::valeur($value);
            if ($flag === null || $flag === '') {
                return false;
            }
            Validator::make([$name => $flag], [$name => ['boolean']])->validate();

            return filter_var($flag, FILTER_VALIDATE_BOOL);
        };

        return [
            AllowedFilter::callback('a_traiter', function (Builder $q, mixed $value) use ($flag): void {
                if ($flag('a_traiter', $value)) {
                    LeaseAttention::for(request()->user())->whereAny($q);
                }
            }),
            AllowedFilter::callback('motif', function (Builder $q, mixed $value): void {
                $motif = ParametreUnique::valeur($value);
                if ($motif === null || $motif === '') {
                    return;
                }
                Validator::make(['motif' => $motif], ['motif' => [Rule::in(LeaseAttention::MOTIFS)]])->validate();
                LeaseAttention::for(request()->user())->whereMotif($q, $motif);
            }),
            AllowedFilter::callback('onboarding_pending', function (Builder $q, mixed $value) use ($flag): void {
                if ($flag('onboarding_pending', $value)) {
                    LeaseAttention::for(request()->user())->whereMotif($q, 'onboarding_incomplete');
                }
            }),
            AllowedFilter::callback('search', function (Builder $q, mixed $value): void {
                // P216.05 (ADR-0075) — `filter[search][]=…` vaut une recherche absente.
                $term = ParametreUnique::valeur($value);
                if ($term !== null) {
                    LeaseSearch::apply($q, $term);
                }
            })->delimiter(''),
            // TCK-3958 (P342.09) — les seuls baux dont je suis le bailleur.
            AllowedFilter::custom('as_landlord', new AsLandlordFilter('landlord_id')),
        ];
    }

    /**
     * TCK-2642 — `sort=attention` (la file) et `sort=etat` (en cours d'abord, le tri par défaut).
     *
     * @return array<int, AllowedSort>
     */
    protected static function customQuerySorts(): array
    {
        return [
            AllowedSort::custom('attention', new LeaseAttentionSort),
            AllowedSort::custom('etat', new LeaseStatusRankSort),
        ];
    }

    /** @param  list<array<string, mixed>>  $entries */
    public function setAttentionBlock(array $entries): void
    {
        $this->attention = $entries;
    }

    /** @return list<array<string, mixed>>|null */
    public function attentionBlock(): ?array
    {
        return $this->attention;
    }

    /** @param  array{next_due: ?array<string, mixed>, overdue_count: int, overdue_amount: float, late_fees_outstanding_amount: float, next_due_notice_date?: ?\DateTimeInterface}  $summary */
    public function setDueSummary(array $summary): void
    {
        $this->dueSummary = $summary;
    }

    /** @return array{next_due: ?array<string, mixed>, overdue_count: int, overdue_amount: float, late_fees_outstanding_amount: float, next_due_notice_date?: ?\DateTimeInterface}|null */
    public function dueSummary(): ?array
    {
        return $this->dueSummary;
    }

    /**
     * TCK-3786 (P326.09, ADR-0151 § 7) — les LOCATIONS en cours, préavis compris : la seule définition de « locataire »
     * (rôle `tenant`, demande d'intervention, annonces, cartes du logement et du loyer) et de « bail actif » dans les comptes (P326.10). L'acheteur d'une vente n'en est
     * pas un. Colonnes qualifiées : elle se lit aussi à travers une jointure de `customers`, qui porte un `status`.
     *
     * @param  Builder<Lease>  $query
     * @return Builder<Lease>
     */
    public function scopeLocationsEnCours(Builder $query): Builder
    {
        return $query->whereIn($query->qualifyColumn('status'), self::ONGOING_STATUSES)->locations();
    }

    /**
     * TCK-3788 (P326.10, ADR-0151 § 8) — hors ventes, de tout statut. `$table` : l'alias sous lequel la requête lit les baux.
     *
     * @param  Builder<Lease>  $query
     * @return Builder<Lease>
     */
    public function scopeLocations(Builder $query, ?string $table = null): Builder
    {
        return $query->where(($table ?? $query->getModel()->getTable()).'.type', '!=', LeaseType::Sale->value);
    }

    /** {@see self::scopeLocationsEnCours()}, sur une ligne déjà lue (`status` et `type` chargés). */
    public function estUneLocationEnCours(): bool
    {
        return in_array($this->status?->value, self::ONGOING_STATUSES, true) && $this->type !== LeaseType::Sale;
    }

    /**
     * TCK-3782 (P326.07, ADR-0151 § 6) — hors ventes CONCLUES : une vente `active` dont le bien est passé « Vendu », supprimé
     * depuis ou non. Elle ne retient plus ni un compte, ni une fiche, ni le bien, et reste `active` : le bien ne se revend
     * pas (`BauxEnCours::ventesActives()`). La seule définition, à ajouter à une lecture d'{@see self::OPEN_STATUSES}.
     *
     * @param  Builder<Lease>  $query
     * @return Builder<Lease>
     */
    public function scopeSaufVentesConclues(Builder $query): Builder
    {
        return $query->whereNot(fn (Builder $q) => $q->ventesConclues());
    }

    /**
     * Les ventes conclues ({@see self::scopeSaufVentesConclues()}).
     *
     * @param  Builder<Lease>  $query
     * @return Builder<Lease>
     */
    public function scopeVentesConclues(Builder $query): Builder
    {
        return $query->where($query->qualifyColumn('type'), LeaseType::Sale->value)
            ->where($query->qualifyColumn('status'), LeaseStatus::Active->value)
            ->whereIn($query->qualifyColumn('property_id'), Property::withTrashed()->where('status', PropertyStatus::Sold->value)->select('id'));
    }

    /**
     * TCK-2637 — le bail COURANT de son bien ({@see Occupation::current()}).
     *
     * @param  Builder<Lease>  $query
     * @return Builder<Lease>
     */
    public function scopeCurrent(Builder $query): Builder
    {
        return $query->where(fn (Builder $q) => Occupation::current($q, $q->getModel()->getTable()));
    }

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    public function landlord(): BelongsTo
    {
        return $this->belongsTo(User::class, 'landlord_id');
    }

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Customer::class, 'tenant_id');
    }

    public function agency(): BelongsTo
    {
        return $this->belongsTo(Agency::class);
    }

    /** TCK-595 (ADR-0049 §1) — le négociateur du bail. */
    public function agent(): BelongsTo
    {
        return $this->belongsTo(User::class, 'agent_id');
    }

    /** TCK-595 (ADR-0049 §3) — les lignes du grand livre nées à l'activation. */
    public function commissionEntries(): HasMany
    {
        return $this->hasMany(CommissionEntry::class);
    }

    public function booking(): BelongsTo
    {
        return $this->belongsTo(Booking::class);
    }

    public function renewedFrom(): BelongsTo
    {
        return $this->belongsTo(self::class, 'renewed_from_lease_id');
    }

    public function renewals(): HasMany
    {
        return $this->hasMany(self::class, 'renewed_from_lease_id');
    }

    public function guarantor(): BelongsTo
    {
        return $this->belongsTo(Guarantor::class);
    }

    /**
     * Many-to-many guarantors (up to 3 per lease, enforced at API layer).
     * The legacy `guarantor_id` FK is kept for backward compatibility
     * until all consumers migrate to this relation.
     */
    public function guarantors(): BelongsToMany
    {
        return $this->belongsToMany(Guarantor::class, 'lease_guarantor')
            ->withPivot(['role'])
            ->withTimestamps();
    }

    public function terminatedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'terminated_by_id');
    }

    public function earlyTerminationRequestedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'early_termination_requested_by');
    }

    public function earlyTerminationInvoice(): BelongsTo
    {
        return $this->belongsTo(Invoice::class, 'early_termination_invoice_id');
    }

    public function payments(): HasMany
    {
        return $this->hasMany(LeasePayment::class);
    }

    public function inventories(): HasMany
    {
        return $this->hasMany(Inventory::class);
    }

    public function maintenanceRequests(): HasMany
    {
        return $this->hasMany(MaintenanceRequest::class);
    }

    public function documents(): MorphMany
    {
        return $this->morphMany(Document::class, 'documentable');
    }

    public function payouts(): HasMany
    {
        return $this->hasMany(Payout::class);
    }

    public function invoices(): MorphMany
    {
        return $this->morphMany(Invoice::class, 'invoiceable');
    }

    /**
     * TCK-266 — Checklist d'onboarding tenant (au plus 1 par bail,
     * unique sur `lease_id`). Créée automatiquement à `Lease.activated`
     * par {@see CreateTenantOnboardingChecklist}.
     */
    public function onboardingChecklist(): HasOne
    {
        return $this->hasOne(TenantOnboardingChecklist::class);
    }

    public function registerMediaCollections(): void
    {
        $this->addMediaCollection('lease_deposit_refund');
        // TCK-596 §4B (ADR-0042 §1) — le contrat FIGÉ que les parties signent (PDF rendu à la
        // demande de signature, ou scan de la voie papier). Privé, un seul fichier.
        $this->addMediaCollection('signed_contract')->singleFile()->useDisk(config('media-library.disk_name'));
    }

    /**
     * TCK-596 §4B (ADR-0042 §3) — les preuves de consentement. Seules comptent celles dont
     * l'empreinte est celle du contrat figé ({@see self::currentSignatures()}).
     */
    public function signatures(): HasMany
    {
        return $this->hasMany(LeaseSignature::class);
    }

    /** @return Collection<int, LeaseSignature> */
    public function currentSignatures()
    {
        if ($this->contract_sha256 === null) {
            return new Collection;
        }

        return $this->signatures()->where('document_sha256', $this->contract_sha256)->get();
    }

    /**
     * TCK-596 (ADR-0042 §1) — les octets du contrat figé, SEULEMENT s'ils ont l'empreinte
     * enregistrée ; `null` si le média manque ou ne correspond plus. Les lecteurs ferment à l'échec.
     *
     * TCK-3431 (P289.06) — un stockage qui ne répond pas n'est pas un contrat introuvable : il lève un 503
     * `lease_signature.contract_unavailable`, qui ferme aussi. Tout échec est rapporté.
     */
    public function frozenContractBytes(): ?string
    {
        if ($this->contract_sha256 === null) {
            return null;
        }
        $media = $this->getFirstMedia('signed_contract');
        if ($media === null) {
            report(new RuntimeException("Bail #{$this->id} : le contrat figé n'a plus de média."));

            return null;
        }

        $fichiers = app(PrivateMediaAccess::class);
        try {
            $stream = $fichiers->readStream($media);
            $bytes = stream_get_contents($stream);
            fclose($stream);
            throw_if($bytes === false, RuntimeException::class, "Bail #{$this->id} : la lecture du contrat figé a échoué.");
        } catch (Throwable $e) {
            report($e);
            abort_code_if(rescue(fn () => $fichiers->fichierPresent($media), true, false), 503, 'lease_signature.contract_unavailable');

            return null;
        }

        if (! hash_equals((string) $this->contract_sha256, hash('sha256', $bytes))) {
            report(new RuntimeException("Bail #{$this->id} : le contrat figé (média #{$media->id}) n'a plus l'empreinte enregistrée."));

            return null;
        }

        return $bytes;
    }

    /**
     * TCK-607 (n3) — décision du porteur du 2026-11-16, option (b), ADR-0042 amendé : les garants
     * sont imprimés au contrat, ils ne bougent que tant qu'il n'est pas signé (`draft`,
     * `pending_signature`, où {@see unfreezeContract()} le défige). Sur un bail `active`, une seule
     * exception : l'enfant d'un renouvellement qui n'a encore AUCUN garant en reçoit un (il naît
     * sans, amendement TCK-2316). La règle UNIQUE : l'API la juge sous verrou
     * (`LeaseController::attachGuarantor`/`detachGuarantor`, 409 `lease.guarantors_frozen`), la
     * ressource la sert à la fiche (`abilities.attach_guarantor`).
     */
    public function acceptsGuarantorChange(int $guarantorsCount, bool $attaching): bool
    {
        if (in_array($this->status, [LeaseStatus::Draft, LeaseStatus::PendingSignature], true)) {
            return true;
        }

        return $attaching
            && $this->status === LeaseStatus::Active
            && $this->renewed_from_lease_id !== null
            && $guarantorsCount === 0;
    }

    /**
     * TCK-596 §4B (ADR-0042 §1) — défige le contrat d'un bail en attente de signature : les
     * signatures posées sur l'ancienne empreinte cessent de compter. Appelé par toute écriture qui
     * change ce que le PDF figé dit (colonnes ci-dessous, garants).
     */
    public function unfreezeContract(): void
    {
        if ($this->status === LeaseStatus::PendingSignature && $this->contract_sha256 !== null) {
            $this->forceFill(['contract_sha256' => null, 'signature_requested_at' => null])->saveQuietly();
        }
    }

    /**
     * TCK-596 (VERIF-596 M2) — les colonnes que le contrat IMPRIME, parce que le bail les exécute
     * après activation (échéancier, pénalités, préavis, conditions). `pdf.leases.contract` a une
     * ligne pour chacune ; `LeaseContractTermsTest` rougit si l'une manque au gabarit, et
     * `LeaseController::update` refuse de les changer une fois le bail signé. Le contrat d'une VENTE n'imprime que les siens
     * (TCK-3784) : ni loyer, ni durée, ni préavis, ni pénalité, ni révision, qu'elle n'exécute pas.
     */
    public const CONTRACT_PRINTED_TERMS = [
        'type', 'start_date', 'end_date', 'renewal_date',
        'monthly_rent', 'monthly_charges', 'sale_price', 'currency', 'deposit_amount',
        'payment_frequency', 'payment_day', 'entry_month_billing',
        'late_fee_percent', 'late_fee_grace_days', 'notice_period_days',
        'early_termination_penalty_months', 'rent_review_max_pct',
        'terms', 'special_conditions',
    ];

    /**
     * TCK-3784 (P326.08, ADR-0151 § 7) — le nom du contrat et son étiquette dans les documents : une vente n'est pas un bail.
     *
     * @return array{titre: string, etiquette: string}
     */
    public function nomDuContrat(): array
    {
        return $this->type === LeaseType::Sale
            ? ['titre' => 'Contrat de vente', 'etiquette' => 'Vente']
            : ['titre' => 'Contrat de bail', 'etiquette' => 'Bail'];
    }

    /**
     * TCK-3624 — des termes imprimés, ceux que `PATCH /api/leases/{lease}` ne change que sur un brouillon ; les autres
     * se changent encore pendant la signature, en défigeant le contrat.
     *
     * @var list<string>
     */
    public const DRAFT_ONLY_TERMS = ['payment_day', 'entry_month_billing', 'deposit_amount', 'end_date'];

    /**
     * Les colonnes remplissables que le contrat n'imprime PAS, chacune pour une raison. Avec
     * {@see self::CONTRACT_PRINTED_TERMS}, elles couvrent `$fillable` exactement : une colonne neuve
     * doit choisir son camp (`LeaseContractTermsTest`).
     *
     * @var array<string, string>
     */
    public const CONTRACT_UNPRINTED_COLUMNS = [
        'property_id' => 'imprimé par le bien (adresse, désignation)',
        'landlord_id' => 'imprimé par les parties',
        'tenant_id' => 'imprimé par les parties',
        'agency_id' => 'imprimé par les parties',
        'held_by_agency' => 'à qui va le loyer côté bailleur, le locataire n\'y est pas partie',
        'agent_id' => 'négociateur interne à l\'agence (ADR-0049 §1), pas une partie au contrat',
        'guarantor_id' => 'ancienne colonne ; les garants imprimés sont ceux du pivot',
        'booking_id' => 'origine du bail, pas un terme',
        'renewed_from_lease_id' => 'filiation, pas un terme',
        'reference_number' => 'imprimé en tête',
        'status' => 'cycle de vie',
        'deposit_refunded_amount' => 'sortie du bail, pas un terme',
        'deposit_refunded_at' => 'sortie du bail, pas un terme',
        'deposit_refund_reason' => 'sortie du bail, pas un terme',
        'commission_amount' => 'mandat entre bailleur et agence, le locataire n\'y est pas partie',
        'commission_rate' => 'mandat entre bailleur et agence, le locataire n\'y est pas partie',
        'signed_at' => 'cycle de vie',
        'terminated_at' => 'cycle de vie',
        'termination_reason' => 'cycle de vie',
        'terminated_by_id' => 'cycle de vie',
        'metadata' => 'technique',
        'tenant_welcomed_at' => 'technique',
        'early_termination_requested_at' => 'sortie du bail ; le préavis et l\'indemnité applicables sont imprimés',
        'early_termination_requested_by' => 'sortie du bail',
        'early_termination_effective_date' => 'sortie du bail',
        'early_termination_penalty_amount' => 'sortie du bail ; la règle de calcul est imprimée',
        'early_termination_reason' => 'sortie du bail',
        'early_termination_invoice_id' => 'sortie du bail',
    ];

    /** Les colonnes dont la modification ne change pas le contrat signé. */
    public const CONTRACT_NEUTRAL_COLUMNS = [
        'status', 'signed_at', 'contract_sha256', 'signature_requested_at', 'updated_at',
        'metadata', 'tenant_welcomed_at', 'held_by_agency',
        // ADR-0152 — ce qui était réglé avant n'est pas un terme du contrat.
        'rent_settled_until', 'deposit_settled', 'arrears_rent', 'settlement_declared_by_id', 'settlement_declared_at',
    ];

    protected static function booted(): void
    {
        // TCK-596 §4B (ADR-0042 §1) — second chemin : quel que soit l'appelant (PATCH du bail,
        // révision de loyer, script), une colonne du contrat qui bouge pendant l'attente défige le
        // contrat. La garde vit sur le modèle pour qu'aucune route ne la contourne.
        static::updating(function (Lease $lease): void {
            if ($lease->getOriginal('status') !== LeaseStatus::PendingSignature || $lease->getOriginal('contract_sha256') === null) {
                return;
            }
            $changed = array_diff(array_keys($lease->getDirty()), self::CONTRACT_NEUTRAL_COLUMNS);
            if ($changed !== [] && ! $lease->isDirty('contract_sha256')) {
                $lease->contract_sha256 = null;
                $lease->signature_requested_at = null;
            }
        });
    }

    /**
     * Caution restant à rembourser (deposit_amount − deposit_refunded_amount − la retenue vivante),
     * borné à 0. Lecture seule.
     *
     * TCK-2375 (P04.10, ADR-0039, amendement du 2026-10-25 sur la caution) — la caution ne se rend
     * que si elle est entrée : la base est le plus petit du montant écrit au bail et de la caution
     * encaissée ({@see collectedDeposit()}). Une restitution déjà faite au-delà n'est ni réécrite ni
     * annulée : le reste vaut 0, et rien d'autre ne change. La caution d'une chaîne de
     * renouvellements est une seule caution : ce qu'un bail antérieur en a déjà rendu ou retenu ne
     * se rend pas une seconde fois.
     *
     * VERIF-594 passe 4 (P4-1, P4-2) — ce qui est retenu est réglé autant que ce qui est rendu : une
     * restitution partielle retient le reste par une facture, et la caution est soldée. Sans la
     * retenue, une seconde restitution partielle facturait une retenue de plus, et une restitution
     * échouée dont la retenue était payée se rendait en entier avec une seconde facture.
     */
    public function getDepositRemainingAttribute(): float
    {
        // TCK-4062 (ADR-0174) — d'une vente annulée, tout ce que l'acheteur a versé se rend, pas le seul acompte écrit au contrat.
        $total = $this->type === LeaseType::Sale
            ? $this->collectedDeposit()
            : min((float) ($this->deposit_amount ?? 0), $this->collectedDeposit());
        $refunded = (float) ($this->deposit_refunded_amount ?? 0) + (float) ($this->deposit_retained_amount ?? 0);
        foreach ($this->renewalAncestors() as $ancestor) {
            $refunded += (float) ($ancestor->deposit_refunded_amount ?? 0) + (float) ($ancestor->deposit_retained_amount ?? 0) + $ancestor->liveDepositRetention();
        }

        return max(round($total - $refunded - $this->liveDepositRetention(), 2), 0.0);
    }

    /**
     * TCK-2375 (P04.10) — la caution réellement encaissée : la somme des échéances `deposit` payées du
     * bail et des baux qu'il renouvelle, la définition des cautions détenues des rapports
     * ({@see LeasePayment::scopePaidDepositMovements()}). L'échéancier écrit l'échéance de caution à
     * l'activation, jamais pour un renouvellement (`LeaseService::writeDepositInstalment`) : celle du
     * bail d'origine reste la sienne. Une caution reçue hors plateforme y entre par le `mark-paid` de
     * son échéance (TCK-681).
     *
     * ADR-0152 — la caution déclarée versée avant Takussan est détenue sans échéance ({@see self::scopeCautionReprise()}).
     * ADR-0174 — d'une vente : l'acompte et les parts du prix.
     */
    public function collectedDeposit(): float
    {
        if ($this->getKey() === null) {
            return 0.0;
        }

        $encaissee = (float) $this->partsDeCautionEncaissees()->sum('amount');

        return round($encaissee + (float) self::query()->whereIn('id', $this->idsDeLaCaution())->cautionReprise()->sum('deposit_amount'), 2);
    }

    /**
     * P351.02 (ADR-0159, point 4) — la caution du bail, ou du bail qu'il renouvelle, est-elle détenue par le bailleur ? Oui
     * quand tout ce qui en a été encaissé l'a été par lui, les parts du prix d'une vente comprises. Une part reçue par l'agence, ou versée avant Takussan, la lui laisse.
     */
    public function cautionChezLeBailleur(): bool
    {
        if ($this->getKey() === null) {
            return false;
        }

        $cautions = $this->partsDeCautionEncaissees()->pluck('received_by_landlord');

        return $cautions->isNotEmpty() && $cautions->every(fn ($chezLui): bool => (bool) $chezLui)
            && ! self::query()->whereIn('id', $this->idsDeLaCaution())->cautionReprise()->exists();
    }

    /**
     * Les lignes encaissées de la caution du bail, ou du bail qu'il renouvelle, parts du prix d'une vente comprises.
     *
     * @return Builder<LeasePayment>
     */
    public function partsDeCautionEncaissees(): Builder
    {
        return LeasePayment::query()
            ->whereIn('lease_id', $this->idsDeLaCaution())
            ->paidDepositMovements()
            ->where('payment_type', '!=', LeasePaymentType::DepositRefund->value);
    }

    /** @return list<int> */
    private function idsDeLaCaution(): array
    {
        return [$this->getKey(), ...array_map(fn (self $ancestor) => $ancestor->getKey(), $this->renewalAncestors())];
    }

    /**
     * ADR-0152 (TCK-3756) — les baux ACTIVÉS dont la caution (`deposit_amount`) a été déclarée versée avant Takussan : elle est
     * détenue et se restitue, sans être un encaissement. Toute somme des cautions détenues l'ajoute aux mouvements payés.
     *
     * @param  Builder<Lease>  $query
     * @return Builder<Lease>
     */
    public function scopeCautionReprise(Builder $query): Builder
    {
        return $query->where($query->qualifyColumn('deposit_settled'), true)->whereNotNull($query->qualifyColumn('signed_at'));
    }

    /**
     * Les baux que celui-ci renouvelle, du parent à la racine. Bornée comme
     * `LeaseRenewalService::root()`, contre une filiation corrompue.
     *
     * @return list<self>
     */
    private function renewalAncestors(): array
    {
        $ancestors = [];
        $parentId = $this->renewed_from_lease_id;
        while ($parentId !== null && count($ancestors) < LeaseRenewalService::MAX_CHAIN_DEPTH * 2) {
            $parent = self::query()->find($parentId);
            if ($parent === null) {
                break;
            }
            $ancestors[] = $parent;
            $parentId = $parent->renewed_from_lease_id;
        }

        return $ancestors;
    }

    /**
     * La retenue vivante de la caution : les factures de retenue du bail — celles qu'une restitution a
     * posées et liées à son reversement (`payouts.metadata.invoice_id`), jamais une autre facture du
     * bail — ni annulées ni contrepassées. Payée, une retenue reste retenue, même quand la restitution
     * qui l'a posée a échoué.
     */
    public function liveDepositRetention(): float
    {
        if ($this->getKey() === null) {
            return 0.0;
        }

        $linked = Payout::query()
            ->where('lease_id', $this->getKey())
            ->where('payee_role', PayeeRole::Tenant->value)
            // TCK-2052 — « `tenant` + `lease_id` » ne vaut caution que hors constaté.
            ->whereNull('refunded_payment_id')
            ->whereNotNull('metadata->invoice_id')
            ->selectRaw("(metadata->>'invoice_id')::bigint");

        return (float) Invoice::query()
            ->where('invoiceable_type', self::class)
            ->where('invoiceable_id', $this->getKey())
            ->where('kind', InvoiceKind::Invoice->value)
            ->whereIn('status', [InvoiceStatus::Draft->value, InvoiceStatus::Sent->value, InvoiceStatus::Overdue->value, InvoiceStatus::Paid->value])
            ->whereIn('id', $linked)
            ->sum('total_amount');
    }
}
