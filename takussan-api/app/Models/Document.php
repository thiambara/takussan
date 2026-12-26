<?php

namespace App\Models;

use App\Http\Filters\TypedExactFilter;
use App\Models\Bases\AbstractModel;
use App\Models\Contracts\HasAuditAgency;
use App\Models\Enums\DocumentType;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\PlatformProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Policies\DocumentPolicy;
use App\Services\Agency\AgenceDeLObjet;
use App\Services\Lecture\InventairesLisibles;
use App\Support\Http\ParametreUnique;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Collection;
use Laravel\Scout\Searchable;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Spatie\QueryBuilder\AllowedFilter;

class Document extends AbstractModel implements HasAuditAgency, HasMedia
{
    use HasFactory, InteractsWithMedia, Searchable, SoftDeletes;

    protected $fillable = [
        'documentable_id', 'documentable_type', 'uploaded_by',
        'name', 'type', 'description',
        'is_verified', 'verified_by', 'verified_at',
        'expiry_date', 'metadata',
        // TCK-2759 — un document de fiche client gardé pour l'agence (ADR-0099, amendement du 2026-11-12).
        'is_internal',
    ];

    /** TCK-2759 — la valeur de la colonne en mémoire aussi : un document créé sans le dire n'est pas interne. */
    protected $attributes = ['is_internal' => false];

    protected $casts = [
        'type' => DocumentType::class,
        'is_verified' => 'boolean',
        'is_internal' => 'boolean',
        'verified_at' => 'datetime',
        'expiry_date' => 'date',
        'metadata' => 'array',
    ];

    /**
     * TCK-697 (P23.01, ADR-0055 §3) — une PIÈCE : identité, RIB, NINEA. Rattachée à un profil, elle
     * est refusée sous impersonation ({@see self::isProfilePiece()}), comme `api/kyc/documents/*`.
     */
    public const PIECE_TYPES = [DocumentType::IdCard, DocumentType::Rib, DocumentType::Ninea];

    /**
     * TCK-3200 (P260.03) — la clé de `metadata` qui date la fin de la relation avec la personne qui a déposé la pièce
     * dans un dossier d'agence (jour, `YYYY-MM-DD`) : la purge des pièces de vérification en part.
     */
    public const RELATION_ENDED_AT = 'relation_ended_at';

    /** Les profils qu'un `Document` peut porter — les assistants d'accueil y rangent les pièces. */
    public const PROFILE_TYPES = [
        OwnerProfile::class,
        AgentProfile::class,
        AgencyAdminProfile::class,
        ServiceProviderProfile::class,
        PlatformProfile::class,
    ];

    // TCK-2655 — `documentable_type` et `expiring_within_days` sont des filtres sur mesure
    // ({@see self::customQueryFilters()}).
    protected static array $requestFilterable = ['documentable_id', 'uploaded_by', 'type', 'is_verified'];

    /**
     * TCK-2655 (ADR-0099 §5) — les cibles se nomment par un alias court, plus par le nom de classe
     * complet (encore accepté). `owner_profile` est lisible en liste ; `store` garde sa propre liste.
     */
    public const TARGET_ALIASES = [
        'property' => Property::class,
        'lease' => Lease::class,
        'customer' => Customer::class,
        'owner_profile' => OwnerProfile::class,
        'inventory' => Inventory::class,
        'booking' => Booking::class,
        'user' => User::class,
        'agency' => Agency::class,
    ];

    /** TCK-2655 — « expire bientôt » : la pastille de l'agence et le compte du coffre (ambre à 42 j). */
    public const EXPIRING_SOON_DAYS = 60;

    /** TCK-2655 — le fuseau dans lequel se lit « aujourd'hui » pour l'expiration. */
    public const EXPIRY_TIMEZONE = 'Africa/Dakar';

    /** Le nom de classe d'un alias de cible, ou du nom complet ; nul s'il n'est pas une cible connue. */
    public static function targetClass(mixed $type): ?string
    {
        if (! is_string($type) || $type === '') {
            return null;
        }
        $lower = strtolower($type);

        return self::TARGET_ALIASES[$lower]
            ?? collect(self::TARGET_ALIASES)->first(fn (string $fqcn): bool => strtolower($fqcn) === $lower);
    }

    /**
     * TCK-2655 — `filter[documentable_type]=lease` (alias ou nom complet, liste à virgules ; un type
     * inconnu ne rend rien) et `filter[expiring_within_days]=N` : expire entre aujourd'hui (Dakar)
     * et dans N jours inclus ; déjà expiré, sans date ou valeur illisible : non.
     *
     * @return array<int, AllowedFilter>
     */
    protected static function customQueryFilters(): array
    {
        return [
            AllowedFilter::callback('documentable_type', function (Builder $q, mixed $value): void {
                $raw = ParametreUnique::valeur($value);
                $classes = array_values(array_filter(array_map(
                    fn (string $t): ?string => self::targetClass(trim($t)),
                    $raw === null ? [] : explode(',', $raw),
                )));
                $classes === [] ? $q->whereRaw('1 = 0') : $q->whereIn($q->qualifyColumn('documentable_type'), $classes);
            })->delimiter(''),
            // TCK-2841 (ADR-0099, amendement du 2026-11-14) — déclaré pour être accepté ; la borne de
            // l'arbre (le bien et ses baux hors brouillon) et sa garde vivent dans la requête de base
            // (`DocumentPolicy::listableOnPropertyAndLeases`), que `DocumentController::index` choisit.
            AllowedFilter::callback('property_with_leases', function (): void {})->delimiter(''),
            // TCK-2895 (ADR-0099, amendement du 2026-11-15) — déclarés pour être acceptés : la portée de la
            // cible agence (`DocumentPolicy::listableOnAgency`) et le choix des générés vivent dans
            // `DocumentController::index`.
            AllowedFilter::callback('agency', function (): void {})->delimiter(''),
            AllowedFilter::callback('generated', function (): void {})->delimiter(''),
            AllowedFilter::callback('expiring_within_days', function (Builder $q, mixed $value): void {
                $raw = ParametreUnique::valeur($value);
                if ($raw === null || ! ctype_digit($raw) || strlen($raw) > 4) {
                    $q->whereRaw('1 = 0');

                    return;
                }
                $today = self::today();
                $q->whereBetween($q->qualifyColumn('expiry_date'), [$today->toDateString(), $today->addDays((int) $raw)->toDateString()]);
            })->delimiter(''),
        ];
    }

    /** Aujourd'hui à Dakar, en date de calendrier. */
    public static function today(): CarbonImmutable
    {
        return CarbonImmutable::now(self::EXPIRY_TIMEZONE)->startOfDay();
    }

    /**
     * TCK-2655 — les comptes `expiring_soon` et `unverified` d'une requête déjà bornée, en une requête.
     *
     * @param  Builder<self>  $scoped
     * @return array{expiring_soon: int, unverified: int}
     */
    public static function attentionCounts(Builder $scoped): array
    {
        $today = self::today();
        // `select([])` d'abord : la liste porte les colonnes de `fields[documents]`, qu'un agrégat ne
        // peut pas côtoyer sans GROUP BY (PostgreSQL refuse).
        $row = (clone $scoped)->toBase()->reorder()->select([])
            ->selectRaw(
                'count(*) filter (where expiry_date between ? and ?) as expiring_soon, count(*) filter (where is_verified = false) as unverified',
                [$today->toDateString(), $today->addDays(self::EXPIRING_SOON_DAYS)->toDateString()],
            )
            ->first();

        return ['expiring_soon' => (int) ($row->expiring_soon ?? 0), 'unverified' => (int) ($row->unverified ?? 0)];
    }

    /** TCK-1411 (P151.03) — les filtres exacts typés que leur nom ne dit pas (`TypedExactFilter`). */
    protected static array $requestFilterableTypes = ['uploaded_by' => TypedExactFilter::IDENTIFIANT, 'is_verified' => TypedExactFilter::BOOLEEN];

    protected static array $requestSortable = ['id', 'created_at', 'expiry_date', 'name'];

    protected static array $requestLoadable = ['uploader', 'verifier'];

    protected static array $requestSearchFields = ['name', 'description'];

    protected static array $queryFields = [
        'id', 'documentable_id', 'documentable_type', 'uploaded_by',
        'name', 'type', 'description', 'is_verified', 'expiry_date',
        'created_at', 'updated_at',
        // TCK-987 (P58.02) — la clé de `verifier`, que `DocumentResource` rend déjà.
        'verified_by',
        // TCK-2759 — `DocumentResource` rend `is_internal`.
        'is_internal',
    ];

    /** TCK-697 — pièce (`PIECE_TYPES`) rattachée à un profil (`PROFILE_TYPES`). */
    /** TCK-820 (P23.04) — une pièce, quel que soit le modèle qui la porte. */
    public function isPiece(): bool
    {
        return in_array($this->type, self::PIECE_TYPES, true);
    }

    public function isProfilePiece(): bool
    {
        return $this->isPiece()
            && in_array($this->documentable_type, self::PROFILE_TYPES, true);
    }

    /**
     * TCK-697 — tout sauf les pièces rattachées à un profil. La négation est écrite colonne par
     * colonne, avec ses `NULL` : un `NOT (type IN … AND documentable_type IN …)` écarterait aussi
     * les lignes dont l'une des deux colonnes est nulle (`NOT NULL` n'est pas vrai).
     */
    public function scopeExcludingProfilePieces(Builder $query): Builder
    {
        return $query->where(fn (Builder $q) => $q
            ->whereNull('type')
            ->orWhereNotIn('type', array_map(fn (DocumentType $t) => $t->value, self::PIECE_TYPES))
            ->orWhereNull('documentable_type')
            ->orWhereNotIn('documentable_type', self::PROFILE_TYPES));
    }

    /** TCK-3316 (P276.03) — tout sauf les pièces, quel que soit leur porteur : la forme SQL de `! isPiece()`. */
    public function scopeExcludingPieces(Builder $query): Builder
    {
        $type = $query->getModel()->qualifyColumn('type');

        return $query->where(fn (Builder $q) => $q
            ->whereNull($type)
            ->orWhereNotIn($type, array_map(fn (DocumentType $t) => $t->value, self::PIECE_TYPES)));
    }

    public function toSearchableArray(): array
    {
        return [
            'id' => $this->id,
            'title' => $this->name,
            'description' => $this->description,
            'type' => $this->type?->value,
            'documentable_type' => $this->documentable_type,
            'documentable_id' => $this->documentable_id,
            'uploaded_by' => $this->uploaded_by,
            'created_at' => $this->created_at?->timestamp,
            // TCK-2781 — ce que la règle de lecture lit du porteur, pour que la recherche l'écrive en
            // filtre borné (`DocumentSearchService::filtreDeLecture`) au lieu d'un `NOT id IN [...]`.
            'is_internal' => (bool) $this->is_internal,
            ...$this->porteurPourLIndex(),
            // TCK-2895 (ADR-0099, amendement du 2026-11-15, § 6) — « un document, un locataire, un bien » :
            // le titre du bien et le nom du locataire du porteur, cherchables après le nom de la pièce.
            ...$this->libellesDuPorteur(),
        ];
    }

    /**
     * TCK-2895 — le titre du bien (document de bien ou de bail) et le nom du locataire (document de
     * bail). Nuls pour tout autre porteur, ou un porteur supprimé. Réindexés quand ils changent
     * (`DocumentsDuPorteurObserver`).
     *
     * @return array{carrier_property_title: ?string, carrier_tenant_name: ?string}
     */
    public function libellesDuPorteur(): array
    {
        $porteur = $this->documentable_type !== null ? $this->documentable : null;
        $bien = match (true) {
            $porteur instanceof Property => $porteur,
            $porteur instanceof Lease => $porteur->property,
            default => null,
        };
        $locataire = $porteur instanceof Lease ? $porteur->tenant?->full_name : null;

        return [
            'carrier_property_title' => $bien?->title,
            'carrier_tenant_name' => $locataire !== null && $locataire !== '' ? $locataire : null,
        ];
    }

    /**
     * Les porteurs que la règle d'auteur ({@see DocumentPolicy::restreindreAuTeleverseur()})
     * juge par leur agence : hors de cette liste (`User`, prestataire, plateforme), un téléversement
     * n'est retiré que si son porteur n'existe plus, et `carrier_agency_id` reste nul.
     */
    public const PORTEURS_D_AGENCE = [
        Property::class, Lease::class, Booking::class, Customer::class, Agency::class,
        Inventory::class, AgencyUpgradeRequest::class,
        OwnerProfile::class, AgentProfile::class, AgencyAdminProfile::class,
    ];

    /** TCK-3251 — tous les modèles qui portent des documents. `GestesSurUnPorteurEnCorbeilleTest` garde la liste. */
    public const PORTEURS = [
        ...self::PORTEURS_D_AGENCE,
        User::class, Guarantor::class, MaintenanceRequest::class, ServiceProviderProfile::class, PlatformProfile::class,
    ];

    /**
     * TCK-2781 — les faits du porteur que la règle de lecture lit, recopiés dans l'index. TCK-3251 — un porteur
     * en corbeille y garde son agence et son sujet ({@see self::porteur()}) ; un porteur qui n'existe plus rend
     * présent faux, agence et sujet nuls, et n'est lu de personne.
     *
     *  - `carrier_present` : le porteur existe, corbeille comprise ;
     *  - `carrier_agency_id` : l'agence du porteur, celle du bien pour un état des lieux (bien en corbeille
     *    compris, P257.02), nulle hors de {@see self::PORTEURS_D_AGENCE} ;
     *  - `subject_user_id` : le compte que la règle d'auteur épargne — le locataire du bail ou de l'état des lieux, le client de
     *    la réservation, le `user_id` de la fiche ou du profil.
     *
     * Ces faits se réindexent quand leur source change : `DocumentsDuPorteurObserver`.
     *
     * @return array{carrier_present: bool, carrier_agency_id: ?int, subject_user_id: ?int}
     */
    public function porteurPourLIndex(): array
    {
        $porteur = $this->porteur();
        $dAgence = $porteur !== null && in_array($porteur::class, self::PORTEURS_D_AGENCE, true);

        $agence = match (true) {
            ! $dAgence => null,
            $porteur instanceof Agency => $porteur->id,
            $porteur instanceof Inventory => InventairesLisibles::bien($porteur)?->agency_id,
            default => $porteur->agency_id,
        };
        $sujet = match (true) {
            $porteur instanceof Lease, $porteur instanceof Inventory => $porteur->tenant?->user_id,
            $porteur instanceof Booking => $porteur->customer?->user_id,
            $porteur instanceof Customer, $porteur instanceof OwnerProfile,
            $porteur instanceof AgentProfile, $porteur instanceof AgencyAdminProfile => $porteur->user_id,
            default => null,
        };

        return [
            'carrier_present' => $porteur !== null,
            'carrier_agency_id' => $agence !== null ? (int) $agence : null,
            'subject_user_id' => $sujet !== null ? (int) $sujet : null,
        ];
    }

    /**
     * TCK-2781 — `toSearchableArray()` lit le porteur et, selon son type, son bien, son locataire ou son
     * client : chargés d'avance, sinon une importation ou une réindexation coûte quatre requêtes par document.
     *
     * @param  Builder<Document>  $query
     * @return Builder<Document>
     */
    protected function makeAllSearchableUsing(Builder $query): Builder
    {
        return $query->with(self::prechargeDuPorteur());
    }

    /**
     * Le porteur est RECHARGÉ, jamais repris de la mémoire : chargé plus tôt avec une partie de ses
     * colonnes (`fields[...]`), il rendrait une agence nulle — la valeur qui laisse passer.
     *
     * @param  Collection<int, Document>  $models
     */
    public function makeSearchableUsing(Collection $models): Collection
    {
        if ($models instanceof EloquentCollection && $models->isNotEmpty()) {
            $models->load(self::prechargeDuPorteur());
        }

        return $models;
    }

    /** @return array<string, \Closure(MorphTo): mixed> */
    private static function prechargeDuPorteur(): array
    {
        return array_fill_keys(['documentable', 'porteurEnCorbeille'], fn (MorphTo $morph) => $morph->morphWith(self::PRECHARGE_DU_PORTEUR));
    }

    private const PRECHARGE_DU_PORTEUR = [
        Inventory::class => ['property', 'tenant'],
        // TCK-2895 — `property` : le titre du bien d'un document de bail (`libellesDuPorteur`).
        Lease::class => ['tenant', 'property'],
        Booking::class => ['customer'],
    ];

    public function shouldBeSearchable(): bool
    {
        return ! $this->trashed();
    }

    public function registerMediaCollections(): void
    {
        $this->addMediaCollection('file')->singleFile();

        // Versioning collection — multiple files, ordered by order_column
        // (= version number set in custom_properties.version_number).
        // Privée, comme `file` : le défaut de `media-library.disk_name` EST le disque privé
        // (ADR-0029 §3). Le repli `'public'` qui figurait ici l'aurait exposée si la clé manquait.
        $this->addMediaCollection('versions');
    }

    /**
     * Return the media item currently marked as the active version, if any.
     * Uses a direct DB query to avoid Spatie's in-memory collection cache.
     */
    public function activeVersion(): ?Media
    {
        return Media::query()
            ->where('model_type', self::class)
            ->where('model_id', $this->id)
            ->where('collection_name', 'versions')
            ->get()
            ->first(fn (Media $m) => (bool) $m->getCustomProperty('is_active', false));
    }

    /**
     * TCK-2300 (P231.02) — le fichier qui fait foi : la version active de `versions` (TCK-097),
     * sinon le fichier d'origine `file`. Tout lecteur qui sert le fichier passe par ici : le lien de
     * partage, `file_url` de la fiche et la revue des demandes d'agence
     * servaient `file` après une nouvelle version.
     *
     * Lu sur la relation `media`, chargée une fois pour les deux collections, comme `getFirstMedia`.
     */
    public function currentFile(): ?Media
    {
        return $this->getMedia('versions')->first(fn (Media $m) => (bool) $m->getCustomProperty('is_active', false))
            ?? $this->getFirstMedia('file');
    }

    /**
     * TCK-1063 (P64.04), TCK-2300 (P231.03) — le fichier vérifié est remplacé : `Document` n'étant
     * pas journalisé, qui l'avait vérifié, et quand, s'écrit au journal d'audit avant d'être
     * effacé. Rien n'est écrit pour une pièce qui n'était pas vérifiée.
     */
    public function logVerificationReset(User $actor): void
    {
        if (! $this->is_verified && $this->verified_by === null) {
            return;
        }

        activity('Document')
            ->performedOn($this)
            ->causedBy($actor)
            ->event('document_verification_reset')
            ->withProperties([
                'verified_by' => $this->verified_by,
                'verified_at' => $this->verified_at?->toIso8601String(),
            ])
            ->log('document_verification_reset');
    }

    public function documentable(): MorphTo
    {
        return $this->morphTo();
    }

    /** Le porteur, corbeille comprise. Se lit par {@see self::porteur()}. */
    public function porteurEnCorbeille(): MorphTo
    {
        return $this->morphTo(__FUNCTION__, 'documentable_type', 'documentable_id')->withTrashed();
    }

    /**
     * TCK-3251 (ADR-0138, amendement du 2026-12-23) — LE porteur du document, corbeille comprise : supprimer un
     * bien, un bail, une réservation ou une fiche client ne change pas qui agit sur ses documents. Nul seulement
     * quand la ligne n'existe plus. `documentable` reste la relation qui dit si le porteur est EN PLACE (lien
     * public, contexte affiché). Le porteur déjà chargé sert tel quel, sans requête.
     */
    public function porteur(): ?Model
    {
        return $this->documentable_type === null ? null : ($this->documentable ?? $this->porteurEnCorbeille);
    }

    /**
     * TCK-4024 (ADR-0044, point 4) — l'agence d'une activité sur ce document est celle de son porteur, supprimé compris ;
     * une pièce de profil n'en rend aucune : l'agence ne la lit pas (`DocumentPolicy::view`), et ses lignes en portent le
     * nom. Le porteur est RELU : chargé avec une partie de ses colonnes, il rendrait une agence nulle.
     */
    public function auditAgencyId(): ?int
    {
        $porteur = $this->documentable_type === null || $this->isProfilePiece() ? null : $this->porteurEnCorbeille()->getResults();

        return $porteur instanceof Model ? app(AgenceDeLObjet::class)->pour($porteur) : null;
    }

    /**
     * Le porteur de chaque document d'une page, en une requête par type, et une de plus pour ceux qui sont en corbeille.
     *
     * @param  EloquentCollection<int, Document>  $documents
     */
    public static function chargerLesPorteurs(EloquentCollection $documents): void
    {
        $documents->loadMissing('documentable');
        $documents->filter(fn (Document $document): bool => $document->documentable === null)->loadMissing('porteurEnCorbeille');
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }

    public function verifier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'verified_by');
    }

    public function shareLinks(): HasMany
    {
        return $this->hasMany(DocumentShareLink::class);
    }
}
