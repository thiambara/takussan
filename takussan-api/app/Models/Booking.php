<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Bases\Auditable;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingSource;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CancellationBy;
use App\Models\Enums\Currency;
use App\Models\Enums\OfferFinancing;
use App\Models\Enums\PaymentStatus;
use App\Services\Booking\BookingDossierService;
use App\Services\Booking\BookingSearch;
use App\Services\Booking\GestesDeLaReservation;
use App\Support\Http\ParametreUnique;
use App\Support\Query\InclusionLueParLeControleur;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Spatie\Activitylog\Support\LogOptions;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\AllowedInclude;

class Booking extends AbstractModel
{
    use Auditable, HasFactory, SoftDeletes;

    protected $fillable = [
        'property_id', 'customer_id', 'created_by_id', 'agency_id',
        'reference_number', 'status',
        'total_amount', 'deposit_amount', 'currency',
        'start_date', 'end_date', 'notes',
        'confirmed_at', 'cancelled_at', 'expires_at', 'expired_at', 'expiry_reason',
        'cancellation_by', 'cancellation_reason', 'metadata',
        // TCK-2579 (ADR-0102) — la nature, et ce qu'une offre ou une candidature retient du bien.
        'kind', 'offer_expires_at', 'list_price_at_booking',
        // TCK-2870 (ADR-0110 § 1) — les conditions de la candidature et de l'offre.
        'term_months', 'renewable', 'security_deposit_months', 'security_deposit_amount',
        'advance_months_at_booking', 'agency_fee_months_at_booking', 'monthly_charges_at_booking',
        'financing', 'signature_within_days', 'conditions',
        // TCK-2893 (ADR-0110 § 4) — le revenu déclaré du candidat, chiffré (`self::SENSITIVE`).
        'declared_monthly_income',
        // TCK-2874 (ADR-0110 § 6) — l'origine (`BookingSource`).
        'source',
        // TCK-2892 (ADR-0110 § 1) — le nombre de voyageurs d'un séjour.
        'guests',
    ];

    /**
     * TCK-2893 (ADR-0110 § 4, ADR-0070 § 3) — le revenu mensuel déclaré du candidat : chiffré (cast
     * `encrypted` simple, colonne `text`), absent de toute sérialisation (`$hidden`, donc de
     * `toArray()` et de l'export du bailleur) et du journal d'activité
     * ({@see self::getActivitylogOptions()}). Il ne sort que masqué et en rapport au loyer
     * (`BookingGuarantorFacts`), et en clair par `GET /api/bookings/{booking}/sensitive` seul. Hors
     * de `$queryFields` : `fields[bookings]=declared_monthly_income` rend 400.
     */
    public const SENSITIVE = ['declared_monthly_income'];

    protected $hidden = self::SENSITIVE;

    protected $casts = [
        'status' => BookingStatus::class,
        // TCK-2874
        'source' => BookingSource::class,
        'currency' => Currency::class,
        'cancellation_by' => CancellationBy::class,
        'total_amount' => 'decimal:2',
        'deposit_amount' => 'decimal:2',
        'start_date' => 'date',
        'end_date' => 'date',
        'confirmed_at' => 'datetime',
        'cancelled_at' => 'datetime',
        'expires_at' => 'datetime',
        'expired_at' => 'datetime',
        'metadata' => 'array',
        'kind' => BookingKind::class,
        'offer_expires_at' => 'date',
        'list_price_at_booking' => 'decimal:2',
        // TCK-2870
        'term_months' => 'integer',
        'renewable' => 'boolean',
        'security_deposit_months' => 'integer',
        'security_deposit_amount' => 'decimal:2',
        'advance_months_at_booking' => 'integer',
        'agency_fee_months_at_booking' => 'decimal:2',
        // TCK-3861
        'monthly_charges_at_booking' => 'decimal:2',
        'financing' => OfferFinancing::class,
        'signature_within_days' => 'integer',
        // TCK-2893
        'declared_monthly_income' => 'encrypted',
        // TCK-2892
        'guests' => 'integer',
    ];

    /**
     * TCK-2893 — la règle d'`Auditable` (le `fillable`, colonnes changées seulement), SANS le revenu
     * déclaré : le journal écrirait la valeur déchiffrée, et `PropertyRedactor` ne masque qu'à la
     * lecture du journal, pas en base.
     */
    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()
            ->logFillable()
            ->logExcept(self::SENSITIVE)
            ->logOnlyDirty()
            ->dontLogEmptyChanges()
            ->useLogName(class_basename(static::class));
    }

    /**
     * TCK-1914 (P170.01, décision du porteur) — les statuts où le client paie sa réservation, à la
     * création de la ligne comme à l'initiation en ligne (`PaymentGatewayService::isPayable`). Une
     * réservation annulée appelle un remboursement, pas un paiement (`docs/features.md` § 1.3). Un SÉJOUR `pending`
     * en est exclu depuis TCK-3468 ({@see self::sejourAAccepter()}).
     *
     * @var list<BookingStatus>
     */
    public const CUSTOMER_PAYABLE_STATUSES = [BookingStatus::Pending, BookingStatus::Confirmed];

    /**
     * TCK-1916 (P170.02, décision du porteur) — les statuts où le personnel enregistre un paiement :
     * ceux du client, plus `completed` (un solde réglé après le séjour).
     *
     * @var list<BookingStatus>
     */
    public const STAFF_PAYABLE_STATUSES = [BookingStatus::Pending, BookingStatus::Confirmed, BookingStatus::Completed];

    // TCK-2579 — `filter[kind]` : les écrans et les compteurs se découpent par nature (ADR-0102).
    protected static array $requestFilterable = ['property_id', 'customer_id', 'created_by_id', 'agency_id', 'status', 'currency', 'kind'];

    protected static array $requestSortable = ['id', 'created_at', 'start_date', 'end_date', 'status'];

    /**
     * TCK-1735 (P167.05) — `filter[managed_by]=me` : les réservations des biens de l'appelant, sous la
     * règle « Mes chiffres » du tableau de bord de l'agent ({@see Property::scopeManagedBy()}), dans
     * son agence active. Toute autre valeur : rien.
     */
    protected static function customQueryFilters(): array
    {
        return [
            AllowedFilter::callback('managed_by', function (Builder $query, mixed $value): void {
                $user = request()->user();
                if ($value !== 'me' || $user === null) {
                    $query->whereRaw('1 = 0');

                    return;
                }
                $query->whereIn($query->qualifyColumn('property_id'), Property::query()
                    ->managedBy($user, $user->staffAgencyId())->select('properties.id'));
            }),
            // TCK-2593 — référence, nom et téléphone du client, titre du bien ({@see BookingSearch}).
            AllowedFilter::callback('search', function (Builder $query, mixed $value): void {
                // P216.05 (ADR-0075) — `filter[search][]=…` vaut une recherche absente.
                $term = ParametreUnique::valeur($value);
                if ($term !== null) {
                    BookingSearch::apply($query, $term);
                }
            })->delimiter(''),
        ];
    }

    // TCK-807 (P21.05) — `agency` n'est pas émis par `BookingResource`. `RequestLoadableEmittedTest` le garde.
    protected static array $requestLoadable = ['property', 'customer'];

    /**
     * P257.12 (TCK-3135, ADR-0139 § 5) — `include=abilities` : « Annuler » sur chaque ligne, jugé par le
     * contrôleur pour toute la page ({@see GestesDeLaReservation::pourLaPage()}).
     *
     * @return array<int, AllowedInclude>
     */
    protected static function getAllowedQueryIncludes(): array
    {
        return [...parent::getAllowedQueryIncludes(), AllowedInclude::custom('abilities', new InclusionLueParLeControleur)];
    }

    protected static array $requestCountable = ['payments'];

    protected static array $requestRangeFilters = ['total_amount'];

    /**
     * TCK-575 — `expires_at` et `expired_at` y sont parce que `response_deadline` en dépend
     * (`BookingResource::CHAMPS_DE_L_ECHEANCE`) : sans eux, toute lecture en sparse fieldset
     * rendait 400 dès qu'elle demandait l'échéance.
     */
    protected static array $queryFields = [
        'id', 'property_id', 'customer_id', 'created_by_id', 'agency_id',
        'reference_number', 'status', 'total_amount', 'deposit_amount', 'currency',
        'start_date', 'end_date', 'confirmed_at', 'cancelled_at', 'expires_at', 'expired_at',
        'created_at', 'updated_at',
        // TCK-2579
        'kind', 'offer_expires_at', 'list_price_at_booking',
        // TCK-2870 (ADR-0110 § 1)
        'term_months', 'renewable', 'security_deposit_months', 'security_deposit_amount',
        'advance_months_at_booking', 'agency_fee_months_at_booking', 'monthly_charges_at_booking',
        'financing', 'signature_within_days', 'conditions',
        // TCK-2874 (ADR-0110 § 6)
        'source',
        // TCK-2892 (ADR-0110 § 1)
        'guests',
    ];

    /**
     * TCK-2579 (ADR-0102 §1) — la nature est posée À L'ÉCRITURE, et toujours : une création qui ne
     * la dit pas (seeders, fabrique avec `kind => null`, tout appelant futur) reçoit celle que
     * donne le bien à cet instant. La fabrique, elle, pose `stay` par défaut (`BookingFactory`). Ici et non dans un écouteur `creating` : les seeders créent sous
     * `Booking::withoutEvents()`, qui le ferait taire, et la colonne est NOT NULL.
     */
    protected function performInsert(Builder $query)
    {
        if ($this->getAttribute('kind') === null && $this->property_id !== null) {
            $property = $this->relationLoaded('property') ? $this->property : Property::withTrashed()->find($this->property_id);
            if ($property !== null) {
                $this->setAttribute('kind', BookingKind::forProperty($property));
            }
        }

        $inserted = parent::performInsert($query);

        // TCK-2872 (ADR-0110 § 2) — le dossier d'une candidature ou d'une offre naît avec elle, par
        // TOUS les chemins de création (saisie du personnel, tunnel public, seeders, fabrique) : ici
        // et non dans un écouteur `created`, que `Booking::withoutEvents()` ferait taire.
        if ($inserted !== false) {
            app(BookingDossierService::class)->seed($this);
        }

        return $inserted;
    }

    /**
     * TCK-2579 — la demande a-t-elle été saisie par quelqu'un d'autre que le client, pour lui ?
     * Vrai quand son auteur n'est pas le compte de la fiche client (fiche sans compte comprise).
     * La voie du client et le tunnel public créent toujours au nom de l'auteur
     * (`BookingService::create`, `$isBookingForSelf`). Une seule définition : la ressource
     * (`recorded_by_staff`) et l'avis au client (`NotifyCustomerOfBookingRecordedOnBehalf`).
     *
     * `null` quand on ne peut pas le dire sans requête : client non chargé.
     */
    public function recordedOnBehalf(): ?bool
    {
        if ($this->customer_id === null || $this->created_by_id === null) {
            return false;
        }
        if (! $this->relationLoaded('customer')) {
            return null;
        }

        return $this->customer !== null && (int) $this->customer->user_id !== (int) $this->created_by_id;
    }

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    /**
     * TCK-4026 — la clé de `metadata` posée à l'annulation quand son motif, écrit par l'agence ou le bailleur, se partage
     * avec le client : la feuille le lui a annoncé. Jamais posée sur une ligne passée.
     */
    public const MOTIF_PARTAGE = 'cancellation_reason_shared';

    public function motifDAnnulationPartage(): bool
    {
        return ($this->metadata[self::MOTIF_PARTAGE] ?? false) === true;
    }

    /**
     * Le motif d'annulation ou de refus, pour CE lecteur : le client relit le sien, et celui d'un autre seulement s'il est
     * partagé ; tout autre lecteur de la réservation le lit.
     */
    public function motifDAnnulationPour(?User $lecteur): ?string
    {
        $motif = $this->cancellation_reason;
        if ($motif === null || $this->cancellation_by === CancellationBy::Customer || $this->motifDAnnulationPartage()) {
            return $motif;
        }
        // Corbeille comprise : une fiche supprimée ne fait pas de son client un autre lecteur.
        $client = $this->customer?->user_id ?? $this->customer()->withTrashed()->value('user_id');

        return $lecteur !== null && $client !== null && (int) $client === (int) $lecteur->id ? null : $motif;
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }

    public function createdBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_id');
    }

    public function agency(): BelongsTo
    {
        return $this->belongsTo(Agency::class);
    }

    /** TCK-2872 (ADR-0110 § 2) — les pièces du dossier ; aucune pour un séjour. */
    public function dossierItems(): HasMany
    {
        return $this->hasMany(BookingDossierItem::class);
    }

    /** TCK-3853 — celles qui ont tenu ou tiennent la demande, `document_exists` disant si la pièce est reçue : une requête pour une page. */
    public function piecesDemandees(): HasMany
    {
        return $this->dossierItems()->whereNotNull('first_requested_at')->withExists('document');
    }

    /** TCK-2893 (ADR-0110 § 3) — les garants de la candidature ou de l'offre, trois au plus. */
    public function guarantors(): BelongsToMany
    {
        return $this->belongsToMany(Guarantor::class, 'booking_guarantor')->withTimestamps();
    }

    /** TCK-2873 (ADR-0110 § 5) — les contre-offres de l'agence sur une offre d'achat. */
    public function counterOffers(): HasMany
    {
        return $this->hasMany(BookingCounterOffer::class);
    }

    /** TCK-2873 — la dernière contre-offre (`BookingResource::counter_offer`, `awaiting`), en une requête pour une page. */
    public function latestCounterOffer(): HasOne
    {
        return $this->hasOne(BookingCounterOffer::class)->latestOfMany();
    }

    public function payments(): HasMany
    {
        return $this->hasMany(BookingPayment::class);
    }

    /**
     * TCK-2152 (P200.01, décision du porteur du 2026-10-24) — à la fermeture (annulation, refus,
     * expiration), les lignes `pending` de la réservation passent `cancelled`. Un checkout ouvert
     * avant la fermeture et confirmé après prend alors le chemin du doublon du webhook
     * (`gateway_duplicate_payment`, avis `payment.duplicate` aux admins d'agence) au lieu d'être
     * écrit `paid` sans tâche de remboursement, et n'entre jamais au reversement du bailleur.
     *
     * À appeler sous le verrou de la réservation, dans la transaction qui la ferme. Ligne à ligne,
     * pour que la matrice de transitions et le journal d'audit s'appliquent.
     */
    public function cancelPendingPayments(): void
    {
        $this->payments()
            // ADR-0160, point 6 — les échecs d'avant aussi : payée ensuite, la ligne est à rendre.
            ->whereIn('status', [PaymentStatus::Pending->value, PaymentStatus::Failed->value])
            ->orderBy('id')
            ->lockForUpdate()
            ->get()
            ->each(static fn (BookingPayment $payment) => $payment->update(['status' => PaymentStatus::Cancelled]));
    }

    /** TCK-1916 (P170.02) — le personnel peut-il encore y enregistrer un paiement ? */
    /** TCK-3742 — fermée sans avoir eu lieu : ce qui y a été encaissé est à rendre. */
    public function closeSansAvoirEuLieu(): bool
    {
        return in_array($this->status, [BookingStatus::Cancelled, BookingStatus::Rejected, BookingStatus::Expired], true);
    }

    public function acceptsStaffPayment(): bool
    {
        return in_array($this->status, self::STAFF_PAYABLE_STATUSES, true);
    }

    /** TCK-1914 (P170.01), TCK-3468 (P280.04) — le client peut-il payer cette réservation maintenant ? */
    public function isPayableByCustomer(): bool
    {
        return in_array($this->status, self::CUSTOMER_PAYABLE_STATUSES, true) && ! $this->sejourAAccepter();
    }

    /** TCK-3468 (P280.04, décision du porteur) — un séjour que personne n'a encore accepté : son acompte se paie après. */
    public function sejourAAccepter(): bool
    {
        return $this->kind === BookingKind::Stay && $this->status === BookingStatus::Pending;
    }
}
