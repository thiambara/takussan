<?php

namespace App\Models;

use App\Http\Filters\TypedExactFilter;
use App\Models\Bases\AbstractModel;
use App\Models\Enums\Currency;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\ServiceProviderBillStatus;
use App\Services\Maintenance\GestesDeLaFactureDIntervention;
use App\Services\Payout\PayoutCalculator;
use App\Support\Query\InclusionLueParLeControleur;
use App\Support\VersionLue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\QueryBuilder\AllowedInclude;

/**
 * TCK-594 (ADR-0039 §8) — la facture d'intervention : pièce REÇUE d'un prestataire, quand `Invoice`
 * est une pièce émise vers un `Customer`.
 *
 * Elle naît de `MaintenanceRequestObserver` au passage à `completed`, se valide ou se rejette par
 * l'agence, et se paie par un `Payout` `payee_role = service_provider` — la même chaîne de quatre
 * yeux que les reversements au bailleur. Refacturable, elle entre dans les FRAIS du reversement au
 * bailleur du bien (`imputed_payout_id`).
 *
 * TCK-2270 (P224.01, ADR-0039 § 8, amendement du 2026-10-25) : elle ne se valide, ne se paie et ne
 * s'impute que pour un travail rendu ({@see self::BILLABLE_REQUEST_STATUSES}) ; la contestation et
 * l'annulation de l'intervention l'annulent, ou la gardent si elle est déjà engagée.
 */
class ServiceProviderBill extends AbstractModel implements HasMedia
{
    use HasFactory, InteractsWithMedia;

    /**
     * TCK-2911 (ADR-0120 § 4) — ce que le bailleur a à sa charge : une facture REFACTURABLE et dans
     * l'un de ces statuts. Une source, lue par le relevé du bailleur ({@see PayoutCalculator}) et
     * par son bilan des interventions.
     */
    public const CHARGED_TO_LANDLORD_STATUSES = [ServiceProviderBillStatus::Validated, ServiceProviderBillStatus::Paid];

    /** Les états d'une intervention dont le travail est rendu : seuls ils valident, paient et imputent sa facture. */
    public const BILLABLE_REQUEST_STATUSES = [MaintenanceStatus::Completed, MaintenanceStatus::Closed];

    protected $fillable = [
        'maintenance_request_id', 'agency_id', 'property_id', 'provider_id',
        'reference_number', 'provider_reference', 'amount', 'currency', 'exceeds_quote', 'status',
        'validated_by_id', 'validated_at', 'rejection_reason', 'rechargeable_to_landlord',
        'imputed_payout_id', 'submitted_at',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
        'currency' => Currency::class,
        'exceeds_quote' => 'boolean',
        'status' => ServiceProviderBillStatus::class,
        'validated_at' => 'datetime',
        'rechargeable_to_landlord' => 'boolean',
        'submitted_at' => 'datetime',
    ];

    protected static array $requestFilterable = ['agency_id', 'property_id', 'provider_id', 'maintenance_request_id', 'status', 'rechargeable_to_landlord'];

    /** TCK-1411 (P151.03) — les filtres exacts typés que leur nom ne dit pas (`TypedExactFilter`). */
    protected static array $requestFilterableTypes = ['rechargeable_to_landlord' => TypedExactFilter::BOOLEEN];

    protected static array $requestSortable = ['id', 'created_at', 'amount', 'validated_at'];

    protected static array $requestLoadable = ['maintenanceRequest', 'property', 'provider', 'payouts'];

    /**
     * P257.12 (TCK-3135, ADR-0139 § 5) — `include=abilities` : les gestes du lecteur sur chaque ligne, jugés
     * par le contrôleur pour toute la page ({@see GestesDeLaFactureDIntervention::pourLaPage()}).
     *
     * @return array<int, AllowedInclude>
     */
    protected static function getAllowedQueryIncludes(): array
    {
        return [...parent::getAllowedQueryIncludes(), AllowedInclude::custom('abilities', new InclusionLueParLeControleur)];
    }

    protected static array $queryFields = [
        'id', 'maintenance_request_id', 'agency_id', 'property_id', 'provider_id',
        'reference_number', 'provider_reference', 'amount', 'currency', 'exceeds_quote', 'status',
        'validated_by_id', 'validated_at', 'rejection_reason', 'rechargeable_to_landlord',
        'imputed_payout_id', 'submitted_at', 'created_at', 'updated_at',
    ];

    /** TCK-2911 (ADR-0120 § 1) — la pièce du prestataire, jointe à « Facturer » : privée. */
    public function registerMediaCollections(): void
    {
        $this->addMediaCollection('invoice')->singleFile();
    }

    /**
     * TCK-2911 (ADR-0120 § 4) — refacturable au bailleur et validée ou payée.
     *
     * @param  Builder<ServiceProviderBill>  $query
     * @return Builder<ServiceProviderBill>
     */
    public function scopeChargedToLandlord(Builder $query): Builder
    {
        $table = $this->getTable();

        return $query->where("{$table}.rechargeable_to_landlord", true)
            ->whereIn("{$table}.status", array_map(fn (ServiceProviderBillStatus $s) => $s->value, self::CHARGED_TO_LANDLORD_STATUSES));
    }

    /** L'intervention de la facture est-elle, À CET INSTANT, dans un état de travail rendu ? Relue en base. */
    public function requestIsBillable(): bool
    {
        return self::query()->whereKey($this->getKey())->whereRequestBillable()->exists();
    }

    /**
     * @param  Builder<ServiceProviderBill>  $query
     * @return Builder<ServiceProviderBill>
     */
    public function scopeWhereRequestBillable(Builder $query): Builder
    {
        $table = $this->getTable();

        return $query->whereExists(fn ($q) => $q->selectRaw('1')->from('maintenance_requests')
            ->whereColumn('maintenance_requests.id', "{$table}.maintenance_request_id")
            ->whereIn('maintenance_requests.status', array_map(fn (MaintenanceStatus $s) => $s->value, self::BILLABLE_REQUEST_STATUSES)));
    }

    /**
     * TCK-3706 (P314.01) — une autre facture ouverte est née pour la même demande : l'index
     * `sp_bills_one_open_per_request` n'en admet qu'une, une facture rejetée ne se renvoie donc plus.
     *
     * @param  Builder<ServiceProviderBill>  $query
     * @return Builder<ServiceProviderBill>
     */
    public function scopeWhereReplaced(Builder $query): Builder
    {
        $table = $this->getTable();

        return $query->whereExists(fn ($q) => $q->selectRaw('1')->from("{$table} as autre")
            ->whereColumn('autre.maintenance_request_id', "{$table}.maintenance_request_id")
            ->whereColumn('autre.id', '!=', "{$table}.id")
            ->whereNotIn('autre.status', [ServiceProviderBillStatus::Rejected->value, ServiceProviderBillStatus::Cancelled->value]));
    }

    public function maintenanceRequest(): BelongsTo
    {
        return $this->belongsTo(MaintenanceRequest::class);
    }

    public function agency(): BelongsTo
    {
        return $this->belongsTo(Agency::class);
    }

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    public function provider(): BelongsTo
    {
        return $this->belongsTo(User::class, 'provider_id');
    }

    public function validator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'validated_by_id');
    }

    /** Le reversement au bailleur qui a retenu cette facture en frais. */
    public function imputedPayout(): BelongsTo
    {
        return $this->belongsTo(Payout::class, 'imputed_payout_id');
    }

    /** Les reversements au prestataire qui paient cette facture (un seul vivant à la fois). */
    public function payouts(): HasMany
    {
        return $this->hasMany(Payout::class);
    }

    /** P367.03 — l'empreinte de la facture telle que l'agence la lit, renvoyée avec sa décision (`expected_version`). */
    public function versionLue(): ?string
    {
        $colonnes = ['amount', 'currency', 'provider_reference', 'submitted_at'];

        return array_diff_key(array_flip($colonnes), $this->getAttributes()) !== [] ? null : VersionLue::empreinte([
            'amount' => (string) $this->amount,
            'currency' => $this->currency?->value,
            'provider_reference' => $this->provider_reference,
            'submitted_at' => $this->submitted_at?->getTimestamp(),
        ]);
    }
}
