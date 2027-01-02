<?php

namespace App\Models;

use App\Http\Filters\AsLandlordFilter;
use App\Http\Filters\DateBoundaryFilter;
use App\Http\Filters\ExactIdentifierFilter;
use App\Http\Filters\TypedExactFilter;
use App\Models\Bases\AbstractModel;
use App\Models\Bases\Auditable;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\BoostBadge;
use App\Models\Enums\CollaboratorRole;
use App\Models\Enums\ContractType;
use App\Models\Enums\Currency;
use App\Models\Enums\PropertyCondition;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyType;
use App\Models\Enums\PropertyVisibility;
use App\Models\Enums\RentPeriod;
use App\Models\Enums\TitleType;
use App\Models\Profiles\OwnerProfile;
use App\Observers\PropertyObserver;
use App\Services\Crm\ProspectMatcher;
use App\Services\Media\AgencyWatermarkContext;
use App\Services\Media\PhotoConversionFormat;
use App\Services\Media\WatermarkRequirement;
use App\Services\Membership\TeamMemberSheet;
use App\Services\Payments\RentMonthStatus;
use App\Services\Property\GestesDuBien;
use App\Services\Property\HeuresDuSejour;
use App\Services\Property\Occupation;
use App\Services\Property\PropertyOccupancy;
use App\Services\Search\PropertySearchService;
use App\Sorts\PropertyRentLateSort;
use App\Support\CaseInsensitive;
use App\Support\DayRange;
use App\Support\Http\ParametreUnique;
use App\Support\Query\InclusionLueParLeControleur;
use App\Support\Search\CleDeQuartier;
use App\Support\Search\PropertyLabels;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Database\Eloquent\Relations\MorphOne;
use Illuminate\Database\Eloquent\Relations\MorphToMany;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Laravel\Scout\ModelObserver;
use Laravel\Scout\Searchable;
use Spatie\Image\Enums\Fit;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;
use Spatie\QueryBuilder\AllowedFilter;
use Spatie\QueryBuilder\AllowedInclude;
use Spatie\QueryBuilder\AllowedSort;

class Property extends AbstractModel implements HasMedia
{
    use Auditable, HasFactory, InteractsWithMedia, Searchable, SoftDeletes;

    /** Le lot qui décide du filigrane sans charger `agency` — cf. `requiresWatermark()`. */
    private ?WatermarkRequirement $watermarkRequirement = null;

    /**
     * TCK-597 (ADR-0043 §5) — vrai pendant {@see withoutModerationGate()}, et seulement pendant.
     * Statique, remis à son état dans un `finally` : jamais un attribut de requête ni un rôle.
     */
    private static bool $moderationGateBypassed = false;

    /**
     * TCK-2637 (ADR-0097 § 1) — `is_online`, posé pour une page entière par {@see markOnline()} sur
     * `include=online` ; `null` : non demandé, et la ressource n'émet rien.
     */
    private ?bool $onlineFlag = null;

    /**
     * TCK-2678 (ADR-0097 § 5) — `offline_reasons`, posé pour une page entière par
     * {@see markOfflineReasons()} sur `include=offlineReasons` ; `null` : non demandé.
     *
     * @var list<string>|null
     */
    private ?array $offlineReasons = null;

    /** TCK-4064 (P364.02) — `has_public_page`, posé par `EtatPublicDuBien::marquer()` ; `null` : non jugé, rien n'est émis. */
    private ?bool $publicPageFlag = null;

    /** TCK-2637 — le bloc `occupancy` posé par `PropertyOccupancy`, ou `null` s'il n'a pas été demandé. */
    private ?array $occupancyBlock = null;

    /**
     * TCK-2905 (ADR-0117 § 4) — `stats_30d`, posé pour une page entière par `PropertyStats30d` sur
     * `include=stats30d` ; `null` : non demandé, et la ressource n'émet rien.
     *
     * @var array{views: int, contacts: int, visits: int}|null
     */
    private ?array $stats30d = null;

    /**
     * P257.03 (TCK-3129, ADR-0139) — les gestes du lecteur sur ce bien, posés par `PropertyController` sur la
     * fiche et, sur `include=abilities`, pour toute la page ; `null` : la ressource n'en émet rien.
     *
     * @var array<string, bool>|null
     */
    private ?array $gestes = null;

    protected $fillable = [
        'user_id', 'agency_id', 'parent_id', 'reference_number',
        'title', 'slug', 'description',
        'type', 'contract_type', 'rent_period', 'title_type', 'status', 'visibility',
        'price', 'currency',
        'area', 'bedrooms', 'bathrooms', 'furnished',
        'floor_number', 'total_floors', 'year_built', 'condition', 'parking_spaces',
        'featured', 'lot_position', 'level', 'admin_monitored', 'is_test',
        'available_from', 'published_at', 'archived_at', 'metadata',
        'rejection_reason', 'submitted_at', 'approved_at', 'rejected_at',
        // TCK-2672 — le code du motif d'une demande de correction.
        'rejection_reason_code',
        'approved_by_user_id', 'rejected_by_user_id',
        // TCK-598 — coût d'entrée d'une location mensuelle, et visite virtuelle (lien seulement).
        'deposit_months', 'advance_months', 'agency_fee_months', 'monthly_charges',
        'virtual_tour_url',
        // TCK-1000 — le bailleur invité pour qui le bien a été saisi, jusqu'à l'acceptation.
        'pending_owner_profile_id',
        // TCK-3982 — gardé par l'agence : jamais de la requête, posé par `TitulaireALaSaisie` et ses voies.
        'held_by_agency',
        // TCK-2892 — les heures d'arrivée et de départ d'un séjour (`HeuresDuSejour`).
        'check_in_from', 'check_out_before',
    ];

    /** Un bien neuf le dit avant son écriture : `BailleurDuBien` ne relit la colonne que d'une ligne partielle. */
    protected $attributes = ['held_by_agency' => false];

    protected $casts = [
        'held_by_agency' => 'boolean',
        'type' => PropertyType::class,
        'contract_type' => ContractType::class,
        'rent_period' => RentPeriod::class,
        'title_type' => TitleType::class,
        'condition' => PropertyCondition::class,
        'status' => PropertyStatus::class,
        'visibility' => PropertyVisibility::class,
        'currency' => Currency::class,
        'price' => 'decimal:2',
        'average_rating' => 'decimal:2',
        'furnished' => 'boolean',
        'featured' => 'boolean',
        'level' => 'integer',
        'admin_monitored' => 'boolean',
        'is_test' => 'boolean',
        'available_from' => 'date',
        'published_at' => 'datetime',
        'archived_at' => 'datetime',
        // TCK-3022 (ADR-0141 § 4) — posée et effacée par `booted()` seul, jamais saisie.
        'left_public_at' => 'datetime',
        // TCK-3539 (P299.04) — de même.
        'offerable_since' => 'datetime',
        'submitted_at' => 'datetime',
        'approved_at' => 'datetime',
        'rejected_at' => 'datetime',
        'platform_hold_at' => 'datetime',
        // TCK-633 lot F (ADR-0061 §5, §7) — projections des boosts, écrites par `BoostLifecycle` seul.
        'ranked_at' => 'datetime',
        'sponsored_until' => 'datetime',
        'badge' => BoostBadge::class,
        'badge_until' => 'datetime',
        'metadata' => 'array',
        'deposit_months' => 'integer',
        'advance_months' => 'integer',
        'agency_fee_months' => 'decimal:2',
        'monthly_charges' => 'decimal:2',
    ];

    /**
     * TCK-2524 — `id` : la vitrine de l'agence (console) nomme les biens de SA sélection par leurs ids
     * (`filter[id]=839,838`), et non par la page courante de la liste — un bien choisi au-delà des cent
     * premiers serait sinon « introuvable ». Filtre d'identifiant : une valeur non entière rend 400
     * (`ExactIdentifierFilter`), et le périmètre de la liste reste celui de l'appelant.
     *
     * @var array<int,string>
     */
    protected static array $requestFilterable = [
        'id', 'user_id', 'agency_id', 'type', 'contract_type', 'rent_period',
        'status', 'visibility', 'title_type', 'condition', 'price', 'bedrooms', 'bathrooms',
        'area', 'currency', 'featured', 'furnished',
    ];

    /** TCK-1411 (P151.03) — les filtres exacts typés que leur nom ne dit pas (`TypedExactFilter`). */
    protected static array $requestFilterableTypes = ['bedrooms' => TypedExactFilter::ENTIER, 'bathrooms' => TypedExactFilter::ENTIER, 'area' => TypedExactFilter::ENTIER, 'featured' => TypedExactFilter::BOOLEEN, 'furnished' => TypedExactFilter::BOOLEEN];

    /** @var array<int,string> */
    protected static array $requestSortable = [
        'id', 'title', 'created_at', 'published_at', 'price', 'views_count', 'area', 'bedrooms', 'bathrooms', 'featured',
        // TCK-3053 — « Mis à jour », la colonne triable (et le tri par défaut) du catalogue de la console.
        'updated_at',
    ];

    /** @var array<int,string> */
    protected static array $requestLoadable = [
        'address', 'agency', 'owner', 'tags', 'children', 'parent', 'collaborators',
    ];

    /** @var array<int,string> */
    protected static array $requestCountable = [
        'bookings', 'leases', 'visits', 'reviews', 'children',
    ];

    /** @var array<int,string> */
    protected static array $requestRangeFilters = ['price', 'area'];

    /** @var array<int,string> */
    protected static array $requestSearchFields = ['title', 'reference_number', 'description'];

    /**
     * TCK-578 (ADR-0008, amendement du 2026-11-16) — `filter[search]` de `buildQuery()` cherche en
     * SQL : ses appelants sont TOUS des consoles (`/api/properties`, le portefeuille, les sous-biens,
     * `/api/admin/agencies/{agency}/properties`, les biens d'un bailleur), qui listent brouillons,
     * biens en attente, refusés et privés — que l'index PUBLIC ne contient pas et ne contiendra pas
     * ({@see shouldBeSearchable()}). La recherche publique reste au moteur (`PropertySearchService`).
     */
    protected static function rechercheParLaBase(): bool
    {
        return true;
    }

    /**
     * TCK-578 (AC4) — la référence exacte en tête, puis le titre, puis le reste ; l'ordre par défaut
     * de l'appelant départage. Repli de casse par {@see CaseInsensitive}, comme le filtre.
     *
     * @return array{0: string, 1: array<int, mixed>}
     */
    protected static function rangDeRechercheSql(string $valeur, string $motif): array
    {
        return [
            'CASE WHEN '.CaseInsensitive::sql('properties.reference_number').' = ? THEN 0'
            .' WHEN '.CaseInsensitive::sql('properties.title').' LIKE ? THEN 1 ELSE 2 END',
            [CaseInsensitive::fold($valeur), $motif],
        ];
    }

    /** @var array<int,string> */
    /** TCK-596 (ADR-0041) — l'empreinte du jeton d'export iCal ne sort d'aucune sérialisation. */
    protected $hidden = ['ical_export_token_hash'];

    protected static array $queryFields = [
        'id', 'user_id', 'agency_id', 'parent_id', 'reference_number',
        'title', 'slug', 'type', 'contract_type', 'rent_period', 'title_type', 'status', 'visibility',
        'price', 'currency', 'area', 'bedrooms', 'bathrooms', 'furnished',
        'floor_number', 'total_floors', 'year_built', 'condition', 'parking_spaces', 'featured',
        'views_count', 'favorites_count', 'available_from', 'published_at', 'created_at', 'updated_at',
        'deposit_months', 'advance_months', 'agency_fee_months', 'monthly_charges', 'virtual_tour_url',
        'ranked_at', 'sponsored_until', 'badge', 'badge_until',
        // TCK-2892
        'check_in_from', 'check_out_before',
    ];

    /**
     * TCK-2637 — deux inclusions calculées, lues par le contrôleur pour toute la page, et non des
     * relations : `include=occupancy` (le bloc d'occupation, `PropertyOccupancy`) et `include=online`
     * (`is_online`, {@see onlineAmong()}). `is_online` n'est PAS un champ de `fields[properties]` :
     * un champ calculé derrière les sparse fieldsets est la voie écartée d'ADR-0021.
     *
     * @return array<int, AllowedInclude>
     */
    protected static function getAllowedQueryIncludes(): array
    {
        return [
            ...parent::getAllowedQueryIncludes(),
            AllowedInclude::custom('occupancy', new InclusionLueParLeControleur),
            AllowedInclude::custom('online', new InclusionLueParLeControleur),
            // TCK-2678 — `offline_reasons` ({@see offlineReasonsAmong()}), à part de `online` : ses
            // lecteurs actuels ne paient pas ses requêtes.
            AllowedInclude::custom('offlineReasons', new InclusionLueParLeControleur),
            // TCK-2905 (ADR-0117 § 4) — `stats_30d` (vues, contacts, visites sur 30 jours), amorcé pour la page
            // par `PropertyController::index` seul ; jamais un champ de `fields[properties]` (ADR-0021).
            AllowedInclude::custom('stats30d', new InclusionLueParLeControleur),
            // P257.03 (TCK-3129, ADR-0139 § 5) — `abilities`, jugé pour la page par `PropertyController::index` seul.
            AllowedInclude::custom('abilities', new InclusionLueParLeControleur),
            // TCK-3053 — `main_photo_url` du catalogue de la console (`GET /api/admin/properties`), la vignette de la
            // carte du téléphone : le contrôleur du catalogue charge les photos pour toute la page. Ailleurs, sans effet.
            AllowedInclude::custom('mainPhoto', new InclusionLueParLeControleur),
        ];
    }

    /**
     * TCK-2637 — `sort=retard` : les loyers du mois en retard d'abord, le plus ancien en tête.
     *
     * @return array<int, AllowedSort>
     */
    protected static function customQuerySorts(): array
    {
        return [AllowedSort::custom('retard', new PropertyRentLateSort)];
    }

    protected static function booted(): void
    {
        static::creating(function (self $m) {
            if (empty($m->slug)) {
                // TCK-618 (contrainte 1) — `Str::slug()` rend '' pour un titre en émojis, en
                // idéogrammes ou fait de tirets : le slug devenait `-XXXXXX`. Repli `bien`, à la
                // CRÉATION seulement — aucun slug existant ne change (pas de redirection d'un ancien).
                // TCK-3973 — au plus 248 caractères du titre : avec le tiret et les 6 du suffixe, la colonne (255).
                $base = rtrim(substr(Str::slug((string) $m->title), 0, 248), '-');
                $m->slug = ($base !== '' ? $base : 'bien').'-'.Str::random(6);
            }
            if (empty($m->reference_number)) {
                $m->reference_number = 'TK-'.now()->format('Y').'-'.strtoupper(Str::random(6));
            }
            // TCK-3022 — un bien neuf n'a jamais quitté le public : une copie (`replicate()`,
            // `PropertyDuplicationService`) n'hérite pas de la date de sortie de sa source.
            $m->left_public_at = null;
            $m->offerable_since = null;
        });

        // TCK-3022 (ADR-0141 § 4) — `left_public_at` date la SORTIE du public ({@see scopePublic()},
        // lu tel quel : ADR-0097). Avant l'écriture, l'état en base ; après, le nouvel état.
        static::saving(fn (self $m) => $m->noterEnLigneAvantEcriture());
        static::saved(fn (self $m) => $m->daterLaSortieDuPublic());
        static::updated(fn (self $m) => $m->daterLeRetourProposable());

        // Invariant: a rental listing must always carry a billing period.
        // If contract_type=rent but rent_period is missing/cleared, default
        // to monthly — the most common rental cadence in the local market.
        // TCK-2703 — la règle vit dans `avecPeriodeParDefaut()`, que les seeders (sous
        // `withoutEvents()`, donc sans ce crochet) appliquent aussi.
        static::saving(function (self $m) {
            if ($m->contract_type === ContractType::Rent && $m->rent_period === null) {
                $m->rent_period = self::avecPeriodeParDefaut(['contract_type' => $m->contract_type])['rent_period'];
            }
        });

        // TCK-508 — invariant : un bien de la famille foncière n'a pas d'état déclaré,
        // y compris quand un changement de type le fait basculer (villa → terrain). La
        // valeur héritée mentirait sur la fiche et répondrait à `q=neuf`. Posé ici et non
        // dans les FormRequest, parce que la modification peut changer le TYPE seul.
        // ⚠ `withoutEvents()` (les seeders) le contourne : ils portent leur propre garde.
        static::saving(function (self $m) {
            if ($m->condition !== null && ! PropertyCondition::appliesTo($m->type)) {
                $m->condition = null;
            }
        });

        // TCK-2892 — invariant : les heures d'arrivée et de départ n'appartiennent qu'à un séjour
        // (location à la nuit ou à la semaine). Un bien qui passe au mois ou à la vente les perd,
        // comme l'état d'un terrain (TCK-508) : gardées, elles s'afficheraient sur une fiche qui
        // n'en a pas. ⚠ `withoutEvents()` (les seeders) le contourne.
        static::saving(function (self $m) {
            // Seulement quand une heure est posée ET que le contrat est lu : un modèle chargé sans
            // ces colonnes ne doit rien effacer.
            $attributs = $m->getAttributes();
            if (($m->check_in_from !== null || $m->check_out_before !== null)
                && array_key_exists('contract_type', $attributs) && array_key_exists('rent_period', $attributs)
                && ! HeuresDuSejour::sApplique($m->contract_type, $m->rent_period)) {
                $m->check_in_from = null;
                $m->check_out_before = null;
            }
        });

        // TCK-633 lot F (ADR-0061 §7) — l'ordre organique est `ranked_at`. Une (re)publication le
        // porte à la date de publication, sauf s'il est déjà plus récent (une Remontée) ou s'il est
        // écrit explicitement dans la même sauvegarde.
        static::saving(function (self $m) {
            if ($m->published_at !== null && $m->isDirty('published_at') && ! $m->isDirty('ranked_at')
                && ($m->ranked_at === null || $m->ranked_at->lt($m->published_at))) {
                $m->ranked_at = $m->published_at;
            }
        });

        // TCK-633 lot F (ADR-0061 §5) — une copie (`PropertyDuplicationService`) n'hérite d'aucune
        // mise en avant : elles sont attachées à des boosts payés pour l'original.
        static::replicating(function (self $m) {
            $m->forceFill(['featured' => false, 'sponsored_until' => null, 'badge' => null, 'badge_until' => null, 'ranked_at' => null]);
        });

        // TCK-086 — soft-cascade: detach children when the parent is (soft-)deleted.
        // Hard deletes also flow through this hook before the FK ON DELETE SET NULL fires.
        static::deleting(function (self $m) {
            $m->children()->update(['parent_id' => null]);
        });
    }

    /**
     * French search aliases per property type — indexed as `type_label` so a
     * French type term (e.g. "appartement") matches the English enum value
     * (`apartment`). Meilisearch typo-tolerance then covers misspellings.
     *
     * @var array<string,string>
     */
    /**
     * P127.04 (TCK-1359) — les statuts d'un bien SORTI du portefeuille : le « portefeuille » du
     * bailleur et les « biens gérés » de l'agent comptent tout le reste, `draft`, `pending_review`
     * et `rejected` compris (décision du porteur, 2026-10-22). Plus large que l'exclusion de
     * l'occupation (`PortfolioMetrics::EXCLUDED_PROPERTY_STATUSES`), qui retire aussi les brouillons.
     */
    public const OUT_OF_PORTFOLIO_STATUSES = [PropertyStatus::Archived, PropertyStatus::Sold];

    /**
     * TCK-2637 — les valeurs de `filter[occupancy]` ({@see scopeOccupancyState()}). TCK-2638 :
     * `not_rental`, un bien qui n'est pas à louer (à vendre), hors de l'occupation.
     */
    public const OCCUPANCY_STATES = ['occupied', 'notice', 'vacant', 'not_rental'];

    /**
     * TCK-2638 (lot B) — les valeurs de `filter[listing]` ({@see scopeListingState()}) : les pastilles du
     * mode Annonces, une PARTITION du portefeuille (décision du porteur, 2 a).
     */
    public const LISTING_STATES = ['online', 'pending', 'draft', 'offline'];

    /** TCK-3539 (P299.04) — les statuts dont la sortie vers un statut proposable s'annonce aux agents ; ni vendu, ni archivé. */
    private const RETOURS_ANNONCES = [
        PropertyStatus::Rented, PropertyStatus::Draft, PropertyStatus::UnderMaintenance, PropertyStatus::Unavailable,
    ];

    /** TCK-2638 — les statuts « À valider » d'un bien qui n'est pas en ligne. */
    private const LISTING_PENDING_STATUSES = [PropertyStatus::Pending, PropertyStatus::PendingReview];

    public const TYPE_SEARCH_ALIASES = [
        // TCK-506 — alias enrichis APRÈS mesure de collision de corpus (la
        // règle de TCK-339), relevé dans docs/plans/2026-09-02-tck-506-…md :
        // `appart` 61/61 apartment, `parcelle` 25/49 land (majorité), `lot`,
        // `depot`, `colocation`, `auberge`, `lodge`, `campement`, `verger`
        // 0 hit (aucun jeton pris), `hangar` 18/18 warehouse, `local commercial`
        // 13/13 shop. ÉCARTÉS : `plateau de bureaux` — « plateau » seul rend
        // 24 biens de 10 types, c'est le QUARTIER, l'alias enverrait tout
        // chercheur du Plateau sur les 90 bureaux — et `champ`, 73 hits dont
        // farm 0 (room 38, house 14, villa 14).
        'land' => 'terrain parcelle lot',
        'house' => 'maison',
        'apartment' => 'appartement appart',
        'villa' => 'villa',
        'studio' => 'studio',
        'room' => 'chambre colocation',
        'office' => 'bureau',
        'shop' => 'boutique magasin commerce local commercial',
        'warehouse' => 'entrepot depot hangar',
        'factory' => 'usine',
        'farm' => 'ferme verger',
        'hotel' => 'hotel auberge lodge campement',
        'resort' => 'resort',
        'garage' => 'garage',
        'parking' => 'parking',
        'other' => 'autre',
    ];

    /**
     * Alias de recherche français par type de CONTRAT — indexés dans
     * `contract_label` (TCK-335, étape 8), sur le modèle strict de
     * {@see TYPE_SEARCH_ALIASES} : un mot d'INTENTION écrit en français
     * atteint un bien dont la colonne dit `rent` / `sale`.
     *
     * ⚠ **Ce n'est délibérément pas un synonyme Meilisearch, et c'est mesuré.**
     * Un synonyme réécrit un terme de REQUÊTE en un autre terme de requête ; il
     * ne crée pas un mot absent de l'index. Or « vendre » et « vente »
     * n'apparaissaient dans le texte d'AUCUN bien du catalogue public
     * (mesuré le 2026-08-21 : `q=vente` → 0, `q=vendre` → 0, pour 54 biens en
     * `contract_type=sale`) : déclarer `vente => vendre` aurait fait passer
     * `q=vente` de 0 à 0. Poser `synonyms` aurait en outre installé un SECOND
     * mécanisme parallèle à ces tables d'alias, exactement le défaut que
     * `scripts/check-filtering-single-mechanism.mjs` existe pour refuser
     * ailleurs. Note d'exploitation qui achève le débat : `PATCH /settings`
     * n'efface PAS une clé retirée de la configuration — un synonyme posé une
     * fois ne se retire plus de la production.
     *
     * Les jetons sont DÉDUPLIQUÉS : « à louer » et « à vendre » sont couverts
     * sans les écrire, parce que « à » est un mot vide (`stopWords`,
     * `config/scout.php`) et que le mot restant est présent. Un jeton répété
     * dans un champ indexé ne change rien au filtrage Meilisearch.
     *
     * @var array<string,string>
     */
    public const CONTRACT_SEARCH_ALIASES = [
        'rent' => 'louer location bail loyer',
        'sale' => 'vendre vente achat acheter',
    ];

    /**
     * Vocabulaire d'ameublement — indexé dans `furnished_label` quand, et
     * seulement quand, `furnished` est vrai (TCK-335, étape 8).
     *
     * Ce champ est le SEUL chemin possible du mot « meublé » vers les biens
     * meublés : ni un synonyme, ni {@see TYPE_SEARCH_ALIASES}, ni des tags
     * searchable ne peuvent y mener. Et parce qu'il est DÉRIVÉ de la colonne,
     * il ne peut pas la contredire — au contraire du gabarit de titre qui
     * disait « meublé » sur 12 biens `furnished = false`
     * (cf. `database/seeders/Support/SenegalFakerProvider.php`).
     *
     * Sans accents : Meilisearch normalise à l'indexation comme à la requête,
     * `q=meublé` et `q=meuble` rendent déjà le même ensemble.
     */
    public const FURNISHED_SEARCH_LABEL = 'meuble equipe';

    /**
     * Alias de recherche WOLOF par type de bien — TABLE VOLONTAIREMENT VIDE
     * (TCK-339). Chaque valeur d'enum y a sa clé ; aucune n'a de valeur.
     *
     * ⚠ **Ne remplir qu'après validation par un locuteur wolophone.** Le mot
     * qu'on écrit ici n'est pas un libellé, c'est un CRITÈRE DE RAPPEL : un
     * faux ami indexé rend des résultats, donc il a l'air de marcher. C'est
     * mesuré sur les libellés d'affichage existants, qui ne sont PAS
     * réutilisables tels quels — `land => 'Dëkk'` (village) et
     * `farm => 'Jën'` (poisson) dans `lang/wo/properties.php` — et c'est la
     * raison d'être de cette table séparée.
     *
     * La séance de validation se prépare avec `php artisan search:wolof-review-sheet`,
     * qui imprime pour chaque ligne l'alias français en vigueur, les DEUX
     * libellés wolof existants (back et front) et le nombre de biens que le
     * mot atteint DÉJÀ dans l'index. Cette dernière colonne attrape le risque
     * qu'aucune revue lexicale ne peut voir : la collision de CORPUS. Mesuré
     * le 2026-08-21 sur `takussan_localproperties` (795 documents), `keur`
     * rend **40** résultats — non pas parce que le mot est indexé comme
     * vocabulaire, mais parce que le quartier « Cité Keur Gorgui » existe.
     * Poser `house => 'keur'` ne se verrait donc pas : la requête rendrait des
     * biens avant comme après, et pas les mêmes.
     *
     * Trois faits mesurés le 2026-08-21 qui gouvernent l'écriture des valeurs :
     *  - **Les diacritiques sont normalisés**, à l'indexation comme à la
     *    requête : `q=mëublé` et `q=meuble` rendent le même ensemble (319).
     *    `ë`, `ï`, `é` se ramènent à la lettre nue. Écrire l'alias sans
     *    diacritique n'ampute donc rien — et l'écrire avec ne protège de rien.
     *  - **`oneTypo` est à 5 caractères** (relevé sur l'index vivant) : sous
     *    5 lettres, la tolérance aux fautes est NULLE. `q=ker` ne rend pas
     *    `Keur` (0 contre 40). Un alias de 3 ou 4 lettres — et le wolof en
     *    compte beaucoup — n'a droit à aucune approximation.
     *  - **Un jeton se sépare par une espace**, plusieurs jetons sont permis
     *    par clé, et un jeton répété ne change rien au filtrage.
     *
     * Le champ de destination est `type_label`, celui que TCK-335 a déjà
     * installé — délibérément, et pas un champ neuf : un champ neuf forcerait
     * une édition de `searchableAttributes`, donc un réimport de tous les
     * modèles, et rouvrirait la question de l'ORDRE que TCK-335 a mesurée.
     *
     * @var array<string,string>
     */
    public const TYPE_SEARCH_ALIASES_WO = [
        'land' => '',
        'house' => '',
        'apartment' => '',
        'villa' => '',
        'studio' => '',
        'room' => '',
        'office' => '',
        'shop' => '',
        'warehouse' => '',
        'factory' => '',
        'farm' => '',
        'hotel' => '',
        'resort' => '',
        'garage' => '',
        'parking' => '',
        'other' => '',
    ];

    /**
     * Alias de recherche WOLOF par type de CONTRAT — TABLE VOLONTAIREMENT VIDE
     * (TCK-339), concaténée dans `contract_label`. Mêmes règles que
     * {@see TYPE_SEARCH_ALIASES_WO}.
     *
     * ⚠ **Le piège est ici plus profond qu'ailleurs, et il est déjà réalisé
     * dans les libellés d'affichage** : `lang/wo/properties.php` traduit
     * `sale => 'Jënd'`, qui signifie *acheter*, tandis que
     * `takussan-web/src/messages/wo.json` traduit le même `sale => 'Njaay'`,
     * qui signifie *vente*. Deux mots, deux sens, la même colonne.
     *
     * ⚠⚠ Cela **n'interdit pas** d'indexer un mot d'achat sur un bien en
     * vente : {@see CONTRACT_SEARCH_ALIASES} le fait déjà en français, et
     * c'est délibéré (TCK-335) — `q=acheter` rend 54 biens en vente, mesuré,
     * parce qu'un acheteur cherche avec le verbe de SON intention. La règle
     * n'est pas « pas de verbe d'achat » mais « le verbe doit désigner
     * l'intention que le contrat sert ». Un mot d'achat sur un bien en
     * LOCATION serait la faute ; sur un bien en vente, c'est le but.
     *
     * @var array<string,string>
     */
    public const CONTRACT_SEARCH_ALIASES_WO = [
        'sale' => '',
        'rent' => '',
    ];

    /**
     * Statuses excluded from the public search index filter — mirror of
     * {@see scopePublic()}. A property indexed by {@see shouldBeSearchable()}
     * but in one of these statuses must not surface on the public endpoint.
     *
     * @var array<int,string>
     */
    public const NON_PUBLIC_STATUSES = [
        'draft', 'sold', 'rented', 'archived',
        'under_maintenance', 'unavailable', 'pending_review', 'rejected',
    ];

    /**
     * Concatène l'alias français et l'alias wolof d'une même clé d'enum en UN
     * SEUL jeton de champ (TCK-339).
     *
     * Contrat, et c'est ce que verrouille `PropertySearchableArrayTest` : tant
     * que la table wolof est vide, la valeur rendue est **identique à la chaîne
     * près** à ce que rendait l'accès direct au tableau français. Le mécanisme
     * est donc posé à vide — aucun document ne change, aucun réimport n'est dû.
     * Les valeurs vides sont écartées AVANT la jointure : une table vide ne
     * produit pas d'espace de fin, qui déclencherait un diff de document sur
     * les 795 documents pour rien.
     *
     * `static::` et non `self::` : la liaison tardive est ce qui permet à un
     * double de test de redéclarer les constantes et de PROUVER que le chemin
     * de concaténation existe vraiment. Sans elle, la seule preuve disponible
     * serait « rien n'a changé », qu'une implémentation qui ignore purement la
     * table wolof cocherait tout aussi bien.
     *
     * @param  array<string,string>  $aliasesFr
     * @param  array<string,string>  $aliasesWo
     */
    protected static function joinSearchAliases(array $aliasesFr, array $aliasesWo, ?string $key): string
    {
        if ($key === null) {
            return '';
        }

        $parts = array_filter(
            [trim($aliasesFr[$key] ?? ''), trim($aliasesWo[$key] ?? '')],
            static fn (string $part): bool => $part !== '',
        );

        return implode(' ', $parts);
    }

    public function toSearchableArray(): array
    {
        $address = $this->address;

        $data = [
            'id' => $this->id,
            'title' => $this->title,
            'description' => $this->description,
            'reference_number' => $this->reference_number,
            'type_label' => static::joinSearchAliases(static::TYPE_SEARCH_ALIASES, static::TYPE_SEARCH_ALIASES_WO, $this->type?->value),
            // TCK-335 — deux champs DÉRIVÉS, jamais saisis. Leur POSITION dans
            // `searchableAttributes` (config/scout.php) est une règle de
            // classement, et elle est mesurée : ils y sont EN DERNIER.
            'contract_label' => static::joinSearchAliases(static::CONTRACT_SEARCH_ALIASES, static::CONTRACT_SEARCH_ALIASES_WO, $this->contract_type?->value),
            'furnished_label' => $this->furnished ? self::FURNISHED_SEARCH_LABEL : '',
            // TCK-506 — trois champs DÉRIVÉS des colonnes, index seulement :
            // « F4 » atteint tout bien à 3 chambres que personne ne l'ait écrit,
            // « R+1 », « rdc », « TF », « 300 m2 » de même. Calculés par
            // App\Support\Search\PropertyLabels — ⚠ un diff de CE fichier-là
            // doit réimporter Property : il entre dans l'empreinte
            // `.search-shape` que compare `docker/release.sh`.
            'derived_title' => PropertyLabels::title($this, $address),
            'rooms_label' => PropertyLabels::rooms($this),
            'facts_label' => PropertyLabels::facts($this),
            'type' => $this->type?->value,
            'contract_type' => $this->contract_type?->value,
            'rent_period' => $this->rent_period?->value,
            'status' => $this->status?->value,
            'visibility' => $this->visibility?->value,
            'price' => $this->price !== null ? (float) $this->price : null,
            'bedrooms' => $this->bedrooms,
            'bathrooms' => $this->bathrooms,
            'area' => $this->area,
            'furnished' => (bool) $this->furnished,
            'floor_number' => $this->floor_number,
            // TCK-491 — le critere qui decide d'un achat de terrain au Senegal. Il etait
            // filtrable cote tableau de bord (`$requestFilterable`) et absent du document :
            // la recherche publique ne pouvait donc pas le proposer.
            'title_type' => $this->title_type?->value,
            // TCK-508 — l'état DÉCLARÉ, filtrable (`condition=new,off_plan`). Nul pour un
            // bien qui ne le renseigne pas : il ne répond alors à aucun filtre d'état.
            'condition' => $this->condition?->value,
            'featured' => (bool) $this->featured,
            'is_test' => (bool) $this->is_test,
            'agency_id' => $this->agency_id,
            'user_id' => $this->user_id,
            'available_from' => $this->available_from?->timestamp,
            'published_at' => $this->published_at?->timestamp,
            // TCK-633 lot F (ADR-0061 §7) — l'ordre organique ; repli sur la publication pour un
            // document indexé avant le rattrapage de la migration 500300.
            'ranked_at' => ($this->ranked_at ?? $this->published_at)?->timestamp,
            'created_at' => $this->created_at?->timestamp,
            'city' => $address?->city,
            // TCK-635 (ADR-0062 §8) — départage les villes homonymes (Dinguiraye de Kolda ou de Diourbel).
            'region' => $address?->region,
            'neighborhood' => $address?->neighborhood,
            // TCK-663 (P01.02) — ce que compare le filtre `location` : l'identifiant du référentiel
            // quand l'adresse en porte un, sinon le texte replié (`CleDeQuartier`). Le texte des
            // adresses n'est pas réécrit, et `neighborhood` reste ce que l'on affiche et cherche.
            'geo_neighborhood_id' => $address?->geo_neighborhood_id,
            // TCK-3028 (suite) — la ville du référentiel : les annonces d'une page `/places/{ville}` se filtrent par elle,
            // comme son compteur (`CompteursDuLieu`), jamais par le texte `city` (homonymes, adresses non rattachées).
            'geo_city_id' => $address?->geo_city_id,
            'neighborhood_key' => CleDeQuartier::de($address?->neighborhood),
            // TCK-633 (D9, reverif-2 du lot D) — les seuls équipements que la fiche PUBLIQUE montre :
            // un bien ne se trouve pas par une proposition qu'il porte sans la montrer (celle d'un
            // autre auteur, en attente). Même règle que la fiche, et le filtre SQL de la carte.
            'tags' => $this->tagsVisibles->pluck('name')->all(),
        ];

        if ($address && $address->latitude !== null && $address->longitude !== null) {
            $data['_geo'] = [
                'lat' => (float) $address->latitude,
                'lng' => (float) $address->longitude,
            ];
        }

        return $data;
    }

    /**
     * Eager-load the relations {@see toSearchableArray()} needs so a
     * `scout:import` of the whole table avoids an N+1 per document.
     *
     * @param  Builder<Property>  $query
     * @return Builder<Property>
     */
    protected function makeAllSearchableUsing(Builder $query): Builder
    {
        // TCK-600 — `shouldBeSearchable()` lit le statut de l'agence (ADR-0048).
        return $query->with('address', 'tagsVisibles', 'agency');
    }

    /**
     * TCK-2457 — les statuts qui tiennent un bien hors de l'index, lus par {@see shouldBeSearchable()} ET par
     * {@see scopeIndexable()}. Plus étroite que {@see NON_PUBLIC_STATUSES}, le filtre public du moteur : vendu,
     * loué ou archivé reste indexé, et ne sort d'aucune recherche publique.
     *
     * @var list<PropertyStatus>
     */
    public const NON_INDEXABLE_STATUSES = [
        PropertyStatus::Draft,
        PropertyStatus::PendingReview,
        PropertyStatus::Rejected,
    ];

    /**
     * ⚠ TCK-2457 — {@see scopeIndexable()} en est la traduction en requête, et `IndexablePropertyParityTest` les
     * compare sur toutes les combinaisons : une condition ajoutée ici s'ajoute là, sinon la tuile Santé `search`
     * compte un autre ensemble que l'index.
     */
    public function shouldBeSearchable(): bool
    {
        return ! $this->trashed()
            && $this->visibility === PropertyVisibility::Public
            && ! in_array($this->status, self::NON_INDEXABLE_STATUSES, true)
            && $this->agencyIsPublic();
    }

    /**
     * TCK-2457 — {@see shouldBeSearchable()}, en requête : ce que l'index des biens DOIT contenir. La sonde Santé
     * `search` le compte (une requête, aucun modèle chargé). L'index garde les biens `is_test`, non publiés, vendus
     * ou loués : c'est {@see PropertySearchService::publicFilter()} qui les tient hors de toute
     * recherche publique — {@see scopePublic()} compterait donc un autre ensemble que l'index.
     *
     * `deleted_at` est écrit même sous la portée globale : le scope dit le prédicat entier, `withTrashed()` compris.
     *
     * @param  Builder<Property>  $query
     * @return Builder<Property>
     */
    public function scopeIndexable(Builder $query): Builder
    {
        return $query
            ->whereNull($query->qualifyColumn('deleted_at'))
            ->where($query->qualifyColumn('visibility'), PropertyVisibility::Public)
            ->whereNotIn($query->qualifyColumn('status'), array_map(
                static fn (PropertyStatus $statut): string => $statut->value,
                self::NON_INDEXABLE_STATUSES,
            ))
            ->ofPublicAgency();
    }

    /**
     * TCK-1099 (P90.01) — réindexe le bien s'il doit l'être, l'en retire sinon. `searchable()` sur
     * un modèle ne juge pas {@see shouldBeSearchable()} : appelé seul, il faisait entrer dans
     * l'index un brouillon, un bien privé ou un bien d'agence non active.
     *
     * TCK-1101 (P90.06) — elle suit la synchronisation des modèles, comme `GeoReindexation` et
     * `BoostLifecycle::writeProperty` : coupée (suite hors recherche, seed sous moteur coupé), elle
     * ne fait rien.
     *
     * TCK-1452 (P90.02) — l'écriture attend le commit de la transaction ouverte, s'il y en a une
     * (`DB::afterCommit()` exécute sur-le-champ hors transaction) : sous `SCOUT_QUEUE=false`, un
     * appel explicite écrivait dans Meilisearch aussitôt, et une transaction annulée ensuite
     * laissait l'index dire ce que la base ne disait pas. `SCOUT_AFTER_COMMIT` ne règle que
     * l'observateur de Scout, jamais ces appels.
     */
    public function reindexer(): void
    {
        if (ModelObserver::syncingDisabledFor(self::class)) {
            return;
        }
        DB::afterCommit(fn () => $this->shouldBeSearchable() ? $this->searchable() : $this->unsearchable());
    }

    /**
     * TCK-600 (ADR-0048) — un bien d'agence n'est public que tant que son agence est `active` :
     * `suspended` et `inactive` le retirent de la liste, de la fiche, de la réservation et de
     * l'index. Même règle que l'annuaire des agences.
     */
    public function agencyIsPublic(): bool
    {
        return $this->agency?->status === AgencyStatus::Active;
    }

    /**
     * TCK-595 (ADR-0049), TCK-1735 (P167.05) — les biens de l'agent, sous « Mes chiffres » : ceux
     * qu'il a saisis (`user_id`) ou qu'il suit en collaborateur `agent|manager`, dans son agence
     * active quand il en a une. Le tableau de bord de l'agent les compte, et le filtre
     * `managed_by=me` des réservations les lit : les deux ne peuvent pas diverger.
     *
     * @param  Builder<Property>  $query
     * @return Builder<Property>
     */
    public function scopeManagedBy(Builder $query, User $agent, ?int $agencyId): Builder
    {
        return $query
            ->when($agencyId !== null, fn ($q) => $q->where($q->qualifyColumn('agency_id'), $agencyId))
            ->where(fn ($q) => $q->where($q->qualifyColumn('user_id'), $agent->id)
                ->orWhereIn($q->qualifyColumn('id'), PropertyCollaborator::query()
                    ->select('property_id')
                    ->where('user_id', $agent->id)
                    ->whereIn('role', [CollaboratorRole::Agent->value, CollaboratorRole::Manager->value])));
    }

    /** TCK-600 (ADR-0048) — {@see agencyIsPublic()}, en requête. */
    public function scopeOfPublicAgency(Builder $query): Builder
    {
        return $query->whereHas('agency', fn (Builder $agence) => $agence->where('agencies.status', AgencyStatus::Active));
    }

    /**
     * TCK-2678 (ADR-0097 § 1 et § 5) — LES conditions de « en ligne », une par motif, dans l'ordre où
     * les motifs se disent. {@see scopePublic()} les applique toutes ; {@see offlineReasonsAmong()}
     * rend, pour chaque bien, celles qu'il ne remplit pas. Ajouter une condition ici change d'un coup
     * le filtre, `is_online`, la tuile « En ligne » et le motif — il n'y a pas d'autre définition.
     *
     * `status` rend `status_<valeur>` (`status_rented`, `status_pending_review`…).
     *
     * @return array<string, \Closure(Builder<Property>): mixed>
     */
    public static function conditionsEnLigne(): array
    {
        return [
            'agency_inactive' => fn (Builder $q) => $q->ofPublicAgency(),
            'status' => fn (Builder $q) => $q->whereNotIn('status', self::NON_PUBLIC_STATUSES),
            'not_published' => fn (Builder $q) => $q->whereNotNull('published_at'),
            'private' => fn (Builder $q) => $q->where('visibility', PropertyVisibility::Public),
            'test' => fn (Builder $q) => $q->where('is_test', false),
        ];
    }

    public function scopePublic(Builder $query): Builder
    {
        foreach (self::conditionsEnLigne() as $condition) {
            $condition($query);
        }

        return $query;
    }

    /**
     * TCK-3022 — les colonnes lues par {@see conditionsEnLigne()} sur la ligne du bien. Une écriture
     * qui n'en touche aucune ne peut pas faire entrer ni sortir le bien : aucune requête de plus.
     * Le statut de l'AGENCE n'écrit pas le bien : une suspension ne date rien (et `/status` rend
     * alors 404, `EtatPublicDuBien` exigeant l'agence active) ; une réactivation laisse une date
     * périmée, que `/status` ignore, le bien étant `available`.
     *
     * @var list<string>
     */
    public const COLONNES_DE_LA_MISE_EN_LIGNE = ['status', 'published_at', 'visibility', 'is_test', 'agency_id'];

    /** TCK-3022 — `null` : l'écriture en cours ne touche pas la mise en ligne. */
    private ?bool $enLigneAvantEcriture = null;

    /**
     * Appelée à `saving`, et par qui change une de ces colonnes PLUS TARD, dans `updating` (TCK-3359) : `saving` est
     * alors passé sans la voir, et la sortie du public ne serait pas datée.
     */
    public function noterEnLigneAvantEcriture(): void
    {
        $this->enLigneAvantEcriture = $this->exists && $this->isDirty(self::COLONNES_DE_LA_MISE_EN_LIGNE)
            ? $this->isOnline()
            : null;
    }

    /**
     * TCK-3022 (ADR-0141 § 4) — sorti du prédicat : la date est posée ; revenu : elle est effacée.
     * Écrite par le constructeur de requêtes : ni second `updated`, ni invalidation de plus.
     */
    private function daterLaSortieDuPublic(): void
    {
        $avant = $this->enLigneAvantEcriture;
        $this->enLigneAvantEcriture = null;
        if ($avant === null) {
            return;
        }

        $apres = $this->isOnline();
        if ($avant === $apres && ! $apres) {
            return;
        }

        // Revenu (ou resté) en ligne : effacée, même si la colonne n'a pas été chargée sur ce modèle.
        $date = $apres ? null : now();
        $ligne = static::query()->whereKey($this->getKey())->toBase();
        ($apres ? $ligne->whereNotNull('left_public_at') : $ligne)->update(['left_public_at' => $date]);
        $this->setAttribute('left_public_at', $date);
        $this->syncOriginalAttribute('left_public_at');
    }

    /**
     * TCK-3539 (P299.04) — `offerable_since` date le retour d'un bien parmi ceux qu'un agent propose à ses prospects, que
     * lit leur récapitulatif quotidien : sorti de {@see self::RETOURS_ANNONCES}, ou approuvé pour la première fois.
     *
     * La file de modération s'intercale : un bien libéré y entre sans date et la reçoit à l'approbation ; un bien déjà
     * proposable y entre avec une date (la sienne, ou sa création), que l'approbation d'une retouche garde.
     */
    private function daterLeRetourProposable(): void
    {
        if (! $this->wasChanged('status')) {
            return;
        }

        $avant = $this->getOriginal('status');
        $enFile = [PropertyStatus::PendingReview, PropertyStatus::Rejected];
        $attendu = in_array($avant, self::RETOURS_ANNONCES, true);

        $ligne = static::query()->whereKey($this->getKey())->toBase();
        if (! in_array($this->status, ProspectMatcher::UNOFFERABLE_STATUSES, true)) {
            match (true) {
                $attendu => $ligne->update(['offerable_since' => now()]),
                in_array($avant, $enFile, true) => $ligne->whereNull('offerable_since')->update(['offerable_since' => now()]),
                default => null,
            };
        } elseif (in_array($this->status, $enFile, true) && ! in_array($avant, $enFile, true)) {
            $attendu
                ? $ligne->update(['offerable_since' => null])
                : $ligne->whereNull('offerable_since')->update(['offerable_since' => DB::raw('created_at')]);
        }
    }

    /**
     * TCK-2637 (ADR-0097 § 1) — « en ligne » : ce bien est-il visible du public ? La règle est
     * {@see scopePublic()}, lue telle quelle : `is_online`, `filter[public]` et la tuile « En ligne »
     * de `portfolio-summary` ne peuvent pas diverger. Une requête ; une page passe par
     * {@see onlineAmong()}.
     */
    public function isOnline(): bool
    {
        return static::query()->public()->whereKey($this->getKey())->exists();
    }

    /**
     * TCK-3296 (P256.04) — les biens qui seraient en ligne si leur agence était active : toutes les
     * conditions de {@see conditionsEnLigne()}, moins celle-là. Ce sont ceux qu'une suspension vient
     * de sortir du public.
     *
     * @param  Builder<Property>  $query
     * @return Builder<Property>
     */
    public function scopePublicBarringAgency(Builder $query): Builder
    {
        foreach (Arr::except(self::conditionsEnLigne(), 'agency_inactive') as $condition) {
            $condition($query);
        }

        return $query;
    }

    /**
     * TCK-2638 (lot B) — « hors ligne » au sens large : la NÉGATION de {@see scopePublic()}, jamais une
     * copie de ses conditions (ADR-0097 § 1). Par l'identifiant, pour qu'aucune colonne nulle ne fasse
     * tomber un bien des deux côtés à la fois.
     *
     * @param  Builder<Property>  $query
     * @return Builder<Property>
     */
    public function scopeNotOnline(Builder $query): Builder
    {
        return $query->whereNotIn($query->qualifyColumn('id'), static::query()->public()->select('properties.id'));
    }

    /**
     * TCK-2638 (lot B) — `filter[listing]` et les pastilles du mode Annonces de `portfolio-summary` :
     * `online` ({@see scopePublic()}), puis, parmi les biens qui ne sont pas en ligne, `draft` (brouillon),
     * `pending` (« À valider » : en attente, ou en revue) et `offline` (tout le reste : privé, non publié,
     * loué, vendu, refusé, archivé, agence suspendue…). Chaque bien est dans un état et un seul : les
     * quatre comptes font le total.
     *
     * @param  Builder<Property>  $query
     * @return Builder<Property>
     */
    public function scopeListingState(Builder $query, string $state): Builder
    {
        $status = $query->qualifyColumn('status');

        return match ($state) {
            'online' => $query->public(),
            'draft' => $query->notOnline()->where($status, PropertyStatus::Draft),
            'pending' => $query->notOnline()->whereIn($status, self::LISTING_PENDING_STATUSES),
            'offline' => $query->notOnline()->whereNotIn($status, [PropertyStatus::Draft, ...self::LISTING_PENDING_STATUSES]),
        };
    }

    /**
     * TCK-2637 — les identifiants en ligne parmi `$ids`, en une requête ({@see isOnline()}).
     *
     * @param  list<int>  $ids
     * @return list<int>
     */
    public static function onlineAmong(array $ids): array
    {
        return $ids === [] ? [] : static::query()->public()->whereIn('properties.id', $ids)
            ->pluck('properties.id')->map(fn ($id) => (int) $id)->all();
    }

    /**
     * TCK-2678 (ADR-0097 § 5) — pour chaque bien de `$ids`, les codes des conditions de
     * {@see conditionsEnLigne()} qu'il ne remplit pas, dans leur ordre ; `[]` pour un bien en ligne.
     * Une requête par condition, plus une pour le statut, quel que soit le nombre de biens. Chaque
     * condition est jugée par l'identifiant des biens qui la REMPLISSENT, jamais par sa négation SQL
     * (une colonne nulle ferait tomber un bien des deux côtés à la fois).
     *
     * @param  list<int>  $ids
     * @return array<int, list<string>>
     */
    public static function offlineReasonsAmong(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        // Lu ici et non sur les instances : une liste à `fields[properties]` n'a pas forcément chargé `status`.
        $statuts = static::query()->whereIn('properties.id', $ids)->toBase()->pluck('status', 'id');
        $motifs = array_fill_keys($ids, []);
        foreach (self::conditionsEnLigne() as $code => $condition) {
            $q = static::query()->whereIn('properties.id', $ids);
            $condition($q);
            $remplie = array_flip($q->pluck('properties.id')->map(fn ($id) => (int) $id)->all());
            foreach ($ids as $id) {
                if (! isset($remplie[$id])) {
                    $motifs[$id][] = $code === 'status' ? 'status_'.$statuts[$id] : $code;
                }
            }
        }

        return $motifs;
    }

    /** TCK-2678 — les motifs de CE bien ({@see offlineReasonsAmong()}). */
    public function offlineReasons(): array
    {
        return self::offlineReasonsAmong([(int) $this->getKey()])[(int) $this->getKey()] ?? [];
    }

    /** @param  list<string>  $reasons */
    public function markOfflineReasons(array $reasons): void
    {
        $this->offlineReasons = $reasons;
    }

    /** @return list<string>|null */
    public function offlineReasonsFlag(): ?array
    {
        return $this->offlineReasons;
    }

    /** TCK-2637 — pose `is_online` sur une instance de la page (`PropertyController`). */
    public function markOnline(bool $online): void
    {
        $this->onlineFlag = $online;
    }

    public function onlineFlag(): ?bool
    {
        return $this->onlineFlag;
    }

    public function markPublicPage(bool $open): void
    {
        $this->publicPageFlag = $open;
    }

    public function publicPageFlag(): ?bool
    {
        return $this->publicPageFlag;
    }

    /** @param  array<string, mixed>  $block */
    public function setOccupancyBlock(array $block): void
    {
        $this->occupancyBlock = $block;
    }

    /** @return array<string, mixed>|null */
    public function occupancyBlock(): ?array
    {
        return $this->occupancyBlock;
    }

    /**
     * TCK-2905 — pose `stats_30d` sur une instance de la page (`PropertyController`).
     *
     * @param  array{views: int, contacts: int, visits: int}  $stats
     */
    public function setStats30d(array $stats): void
    {
        $this->stats30d = $stats;
    }

    /** @return array{views: int, contacts: int, visits: int}|null */
    public function stats30d(): ?array
    {
        return $this->stats30d;
    }

    /**
     * P257.03 — pose les gestes du lecteur ({@see GestesDuBien}).
     *
     * @param  array<string, bool>  $gestes
     */
    public function setGestes(array $gestes): void
    {
        $this->gestes = $gestes;
    }

    /** @return array<string, bool>|null */
    public function gestes(): ?array
    {
        return $this->gestes;
    }

    /**
     * TCK-2637 — `filter[occupancy]`, les tuiles de `portfolio-summary` et l'état du bloc
     * `occupancy` ({@see PropertyOccupancy::attach()}) : `occupied` (un bail
     * courant, préavis COMPRIS), `notice` (bail courant en préavis), `vacant` (aucun bail courant).
     * Le bail courant est {@see currentLease()}.
     *
     * TCK-2638 — ces trois états ne valent que pour un bien À LOUER ({@see scopeForRent()}) ; tout
     * autre bien est `not_rental`, bail courant ou non (une vente dont le locataire reste dans les
     * lieux) : occupés + vacants + hors location = tous.
     *
     * @param  Builder<Property>  $query
     * @return Builder<Property>
     */
    public function scopeOccupancyState(Builder $query, string $state): Builder
    {
        return match ($state) {
            'occupied' => $query->forRent()->whereHas('currentLease'),
            'notice' => $query->forRent()->whereHas('currentLease', fn (Builder $lease) => Occupation::onNotice($lease)),
            'vacant' => $query->forRent()->whereDoesntHave('currentLease'),
            'not_rental' => $query->whereNot(fn (Builder $q) => $q->forRent()),
        };
    }

    /**
     * TCK-2638 — LE prédicat de l'occupation : un bien à louer (`contract_type = rent`), toutes
     * périodes confondues (décision du porteur, Q1a). `not_rental` en est la négation, jamais une
     * copie. Limite connue : une courte durée sans bail est `vacant` sans `vacant_since`, donc
     * jamais dans les vacances longues.
     *
     * @param  Builder<Property>  $query
     * @return Builder<Property>
     */
    public function scopeForRent(Builder $query): Builder
    {
        return $query->where($query->qualifyColumn('contract_type'), ContractType::Rent->value);
    }

    /**
     * TCK-2637 — vacant depuis `$days` jours au moins : vacant, et le dernier bail a pris fin
     * ({@see Occupation::lastEnd()}) il y a `$days` jours ou plus. Un bien jamais loué n'a pas de
     * date de vacance (`vacant_since` nul) : il n'y entre pas. TCK-3538 — un bien dont le prochain bail est signé non
     * plus ({@see Occupation::upcoming()}) : il n'est plus à relouer.
     *
     * @param  Builder<Property>  $query
     * @return Builder<Property>
     */
    public function scopeVacantForAtLeast(Builder $query, int $days): Builder
    {
        $lastEnd = Occupation::lastEnd($query->qualifyColumn('id'));

        return $query->occupancyState('vacant')
            ->whereNotExists(fn ($leases) => Occupation::upcoming($leases->selectRaw('1')->from('leases'))
                ->whereColumn('leases.property_id', $query->qualifyColumn('id')))
            ->whereRaw('('.$lastEnd->toSql().') <= ?::date', [...$lastEnd->getBindings(), now()->subDays($days)->toDateString()]);
    }

    /**
     * TCK-2637 — `filter[rent_late]` : le loyer du mois en retard ({@see RentMonthStatus::lateOfMonth()})
     * sur le bail courant, que `$viewer` peut lire.
     *
     * @param  Builder<Property>  $query
     * @return Builder<Property>
     */
    public function scopeRentLate(Builder $query, User $viewer): Builder
    {
        return $query->whereHas('currentLease', fn (Builder $lease) => $lease->visibleTo($viewer)
            ->whereHas('payments', fn (Builder $payments) => RentMonthStatus::lateOfMonth($payments)));
    }

    public function scopeAvailable(Builder $query): Builder
    {
        return $query->where('status', PropertyStatus::Available);
    }

    /**
     * Le PORTEFEUILLE PUBLIC d'un profil — TCK-436.
     *
     * ────────────────────────────────────────────────────────────────────────────────────────────
     * POURQUOI IL COMPOSE LES DEUX SCOPES AU LIEU DE RÉÉCRIRE UN PRÉDICAT
     * ────────────────────────────────────────────────────────────────────────────────────────────
     *
     * Trois prédicats « ce bien est public » coexistaient dans ce dépôt le 2026-08-27, et ils ne
     * désignent pas le même ensemble :
     *
     *   1. {@see scopePublic()} — `visibility=public`, `is_test=false`, `published_at` non nul,
     *      huit statuts exclus. C'est ce que servent `/public/properties` et le sitemap de
     *      TCK-431. Il ADMET donc `pending` et `published` en plus d'`available`.
     *   2. `status=available` + `visibility=public`, écrit à la main quatre fois dans
     *      `PublicAgencyController` et `PublicAgentController` — c'est ce que les fiches
     *      `/agencies/{slug}` et `/agents/{slug}` AFFICHENT réellement.
     *   3. {@see isPubliclyVisible()}, un troisième découpage encore, sur l'instance.
     *
     * L'index public de TCK-436 doit satisfaire les DEUX premiers à la fois, et l'intersection est
     * la seule réponse qui ne mente pas :
     *
     * · plus étroit que (1) ⇒ tout profil listé a une place légitime au sitemap ;
     * · plus étroit que (2) ⇒ **un profil listé a un portefeuille non vide sur sa propre fiche.**
     *   Un index qui annoncerait « 3 biens » et mènerait à une fiche vide est le défaut que ce
     *   ticket existe pour ne pas produire.
     *
     * Elle est COMPOSÉE et non recopiée : le jour où `scopePublic()` change, ce scope suit. Une
     * quatrième liste de statuts écrite ici serait la divergence de demain.
     */
    public function scopePublicPortfolio(Builder $query): Builder
    {
        return $query->public()->available();
    }

    /**
     * TCK-596 (VERIF-596 passe 2 n2, ADR-0041 §5) — le calendrier d'hôte (export iCal, import des
     * flux) ne vit que pour un bien loué à la nuit ou à la semaine, ni archivé ni vendu — le même
     * prédicat que l'onglet de la console (`PropertyDetailTabs`). Un bien archivé exportait encore
     * son calendrier et faisait une requête sortante par flux et par heure, indéfiniment.
     */
    public const HOST_CALENDAR_CLOSED_STATUSES = [PropertyStatus::Archived, PropertyStatus::Sold];

    public function hasHostCalendar(): bool
    {
        return $this->isLetByTheNight() && ! in_array($this->status, self::HOST_CALENDAR_CLOSED_STATUSES, true);
    }

    /** À la nuit ou à la semaine, quel que soit le statut : l'export survit à l'archivage (ADR-0041 § 5, amendement du 2026-12-25). */
    public function isLetByTheNight(): bool
    {
        return $this->contract_type === ContractType::Rent
            && in_array($this->rent_period, [RentPeriod::Daily, RentPeriod::Weekly], true);
    }

    public function scopeWithHostCalendar(Builder $query): Builder
    {
        return $query->where('contract_type', ContractType::Rent->value)
            ->whereIn('rent_period', [RentPeriod::Daily->value, RentPeriod::Weekly->value])
            ->whereNotIn('status', array_map(static fn (PropertyStatus $s): string => $s->value, self::HOST_CALENDAR_CLOSED_STATUSES));
    }

    public function scopeRoots(Builder $query): Builder
    {
        return $query->whereNull('parent_id');
    }

    /**
     * @return array<int, AllowedFilter>
     */
    protected static function getAllowedQueryFilters(): array
    {
        $filters = parent::getAllowedQueryFilters();

        $filters[] = AllowedFilter::callback('parent_id', function (Builder $q, mixed $value): void {
            $isNull = $value === null
                || $value === ''
                || (is_string($value) && strtolower($value) === 'null');

            if ($isNull) {
                $q->whereNull('parent_id');

                return;
            }

            // TCK-1403 (P151.05) — hors de `null`, un identifiant : 400 comme tout filtre `*_id`.
            ExactIdentifierFilter::exiger($value, 'parent_id');

            if (is_array($value)) {
                $q->whereIn('parent_id', $value);

                return;
            }

            $q->where('parent_id', $value);
        });

        $filters[] = AllowedFilter::callback('city', function (Builder $q, mixed $value): void {
            // P216.05 (TCK-2244, ADR-0075) — `filter[city][]=…` vaut une ville absente.
            $city = trim(ParametreUnique::valeur($value) ?? '');
            if ($city === '') {
                return;
            }

            $q->whereHas('address', fn (Builder $address) => $address->whereRaw(CaseInsensitive::sql('city').' like ?', [CaseInsensitive::contient($city)]));
            // TCK-1401 (P151.01) — texte libre : sans délimiteur, spatie découpe « Diop, Awa » en tableau.
        })->delimiter('');

        // P198.03 (TCK-2036) — « publiés » au sens du catalogue (TCK-1115) : la règle que compte
        // l'accueil d'agence, et non le seul `visibility = public`, qui garde loués et vendus.
        $filters[] = AllowedFilter::callback('public', function (Builder $q, mixed $value): void {
            if (filter_var($value, FILTER_VALIDATE_BOOL)) {
                $q->public();
            }
        });

        // TCK-2637 — l'occupation : état, loyer du mois en retard, locataire du bail en cours. Une
        // valeur en liste vaut un filtre absent (ADR-0075) ; une valeur inconnue rend 422.
        $filters[] = AllowedFilter::callback('occupancy', function (Builder $q, mixed $value): void {
            $state = ParametreUnique::valeur($value);
            if ($state === null || $state === '') {
                return;
            }
            Validator::make(['occupancy' => $state], ['occupancy' => [Rule::in(self::OCCUPANCY_STATES)]])->validate();
            $q->occupancyState($state);
        });

        // TCK-2638 (lot B) — l'état d'annonce (pastilles du mode Annonces) ; une valeur en liste vaut un
        // filtre absent (ADR-0075), une valeur inconnue rend 422.
        $filters[] = AllowedFilter::callback('listing', function (Builder $q, mixed $value): void {
            $state = ParametreUnique::valeur($value);
            if ($state === null || $state === '') {
                return;
            }
            Validator::make(['listing' => $state], ['listing' => [Rule::in(self::LISTING_STATES)]])->validate();
            $q->listingState($state);
        });

        $filters[] = AllowedFilter::callback('rent_late', function (Builder $q, mixed $value): void {
            $flag = ParametreUnique::valeur($value);
            if ($flag === null || $flag === '') {
                return;
            }
            Validator::make(['rent_late' => $flag], ['rent_late' => ['boolean']])->validate();
            if (! filter_var($flag, FILTER_VALIDATE_BOOL)) {
                return;
            }
            $viewer = request()->user();
            $viewer === null ? $q->whereRaw('1 = 0') : $q->rentLate($viewer);
        });

        // Le locataire du bail EN COURS, et seulement s'il est lisible par l'appelant : chaque mot
        // dans le prénom ou le nom, casse repliée (`CaseInsensitive`, sans repli des accents).
        $filters[] = AllowedFilter::callback('tenant', function (Builder $q, mixed $value): void {
            $words = preg_split('/\s+/u', trim(ParametreUnique::valeur($value) ?? ''), -1, PREG_SPLIT_NO_EMPTY) ?: [];
            if ($words === []) {
                return;
            }
            $viewer = request()->user();
            if ($viewer === null) {
                $q->whereRaw('1 = 0');

                return;
            }
            $q->whereHas('currentLease', fn (Builder $lease) => $lease->visibleTo($viewer)
                ->whereHas('tenant', function (Builder $tenant) use ($words): void {
                    foreach ($words as $word) {
                        $motif = '%'.addcslashes(CaseInsensitive::fold($word), '\\%_').'%';
                        $tenant->where(fn (Builder $w) => $w
                            ->whereRaw(CaseInsensitive::sql('customers.first_name').' like ?', [$motif])
                            ->orWhereRaw(CaseInsensitive::sql('customers.last_name').' like ?', [$motif]));
                    }
                }));
        })->delimiter('');

        // TCK-2905 — « Tous les bailleurs » : les biens d'un profil bailleur, qu'il ait un compte (`user_id`, dans
        // l'agence du profil) ou qu'il soit invité sans compte (`pending_owner_profile_id`, TCK-1000). Borné à
        // l'agence du personnel de l'appelant (ou à ses propres profils) : un profil d'une autre agence, inconnu
        // ou supprimé rend la même liste vide, jamais une erreur qui dirait qu'il existe.
        $filters[] = AllowedFilter::callback('owner_profile_id', function (Builder $q, mixed $value): void {
            $id = ParametreUnique::valeur($value);
            if ($id === null || $id === '') {
                return;
            }
            ExactIdentifierFilter::exiger($id, 'owner_profile_id');
            $viewer = request()->user();
            $profil = $viewer === null ? null : OwnerProfile::query()->find((int) $id, ['id', 'user_id', 'agency_id']);
            $lisible = $profil !== null && (
                $viewer->agitEnConsole()
                || ($profil->agency_id !== null && (int) $profil->agency_id === $viewer->staffAgencyId())
                || ($profil->user_id !== null && (int) $profil->user_id === (int) $viewer->id)
            );
            if (! $lisible) {
                $q->whereRaw('1 = 0');

                return;
            }
            $q->where(function (Builder $w) use ($profil): void {
                $w->where('pending_owner_profile_id', $profil->id);
                // Un profil invité n'a pas de compte : `where('user_id', null)` serait `IS NULL`.
                if ($profil->user_id !== null) {
                    $w->orWhere(fn (Builder $compte) => $compte->where('user_id', $profil->user_id)
                        ->where('agency_id', $profil->agency_id)
                        ->where('held_by_agency', false));
                }
            });
        });

        // TCK-2926 (ADR-0124) — `filter[agent]={user_id}` : les biens que ce membre gère, par la règle de « Mes
        // chiffres » ({@see scopeManagedBy()}), dans l'agence du PERSONNEL de l'appelant. Un compte qui n'est pas
        // membre de cette agence (autre agence, inconnu) rend la même liste vide, jamais une erreur qui dirait
        // qu'il existe ; `scopeManagedBy` seul laisserait passer l'agent d'ailleurs qui collabore sur un bien d'ici.
        $filters[] = AllowedFilter::callback('agent', function (Builder $q, mixed $value): void {
            $id = ParametreUnique::valeur($value);
            if ($id === null || $id === '') {
                return;
            }
            ExactIdentifierFilter::exiger($id, 'agent');
            $viewer = request()->user();
            $agencyId = $viewer?->staffAgencyId();
            $agent = $viewer === null ? null : User::query()->find((int) $id, ['id']);
            $lisible = $agent !== null && (
                ($agencyId !== null && TeamMemberSheet::isMember($agencyId, (int) $agent->id))
                || ($agencyId === null && $viewer->agitEnConsole())
            );
            if (! $lisible) {
                $q->whereRaw('1 = 0');

                return;
            }
            $q->managedBy($agent, $agencyId);
        });

        // TCK-3958 (P342.09) — les seuls biens dont je suis le bailleur.
        $filters[] = AllowedFilter::custom('as_landlord', new AsLandlordFilter('user_id'));

        $filters[] = AllowedFilter::callback('created_from', function (Builder $q, mixed $value): void {
            if ($value !== null && $value !== '') {
                DateBoundaryFilter::exiger($value, 'created_from');
                $q->where('created_at', '>=', DayRange::start($value));
            }
        });

        $filters[] = AllowedFilter::callback('created_to', function (Builder $q, mixed $value): void {
            if ($value !== null && $value !== '') {
                DateBoundaryFilter::exiger($value, 'created_to');
                $q->where('created_at', '<', DayRange::after($value));
            }
        });

        return $filters;
    }

    public function registerMediaCollections(): void
    {
        // ADR-0029 §3 : les collections d'un bien sont servies au public, et le déclarent — le
        // défaut de `media-library.disk_name` est le disque privé. `MediaDiskCollectionsTest`
        // énumère cette liste.
        $public = config('media-library.public_disk_name');

        // TCK-539 (D2) — `photos` est COUPÉE en deux : l'ORIGINAL sur le disque PRIVÉ, les
        // CONVERSIONS (filigranées) sur le public. Quand les deux vivaient sur `r2-media`,
        // l'original non filigrané se lisait à une clé déduite de `full` — retirer
        // `conversions/` et `-full` de l'URL —, et Cloudflare Transformations le servait
        // même redimensionné : le filigrane se contournait en éditant une chaîne. L'original
        // ne sort plus que par `PrivateMediaAccess::signedUrl()`, à qui détient `viewRaw`.
        //
        // `videos` et `plans` restent ENTIÈREMENT publics : ils n'ont ni conversion ni
        // filigrane, le fichier servi EST le fichier publié — il n'y a pas d'original à protéger.
        $this->addMediaCollection('photos')
            ->useDisk(config('media-library.disk_name'))
            ->storeConversionsOnDisk($public)
            ->acceptsMimeTypes(['image/jpeg', 'image/png', 'image/webp']);

        $this->addMediaCollection('videos')
            ->useDisk($public)
            ->acceptsMimeTypes(['video/mp4', 'video/webm', 'video/quicktime']);

        $this->addMediaCollection('plans')
            ->useDisk($public)
            ->acceptsMimeTypes(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
    }

    /**
     * TCK-539 (D3) — les photos de ce bien doivent-elles porter un filigrane avant d'être
     * servies au public ? La règle vit dans `AgencyWatermarkContext::isEnabledFor()` : c'est
     * elle qu'appliquent `ApplyWatermarkJob` et son listener, et `PublicPhotoUrl` s'y aligne.
     *
     * Ne CHARGE PAS la relation `agency` (seconde passe adverse, R2) : chargée, elle ajoutait un
     * bloc `agency` à chaque élément des listes (`PropertyResource` teste `relationLoaded`), et
     * coûtait une requête par bien. Si elle est déjà là ET digne de foi, elle est lue ; sinon,
     * par `WatermarkRequirement` — un lot commun à toute la liste quand
     * `PropertyResource::collection()` l'a rattaché, une requête pour ce seul bien sinon.
     */
    public function requiresWatermark(): bool
    {
        if ($this->agencyRelationIsReliable()) {
            return AgencyWatermarkContext::isEnabledFor($this->agency);
        }

        return ($this->watermarkRequirement ??= WatermarkRequirement::single($this))->for($this);
    }

    /**
     * La relation `agency` chargée dit-elle vraiment l'agence de ce bien ? (troisième passe
     * adverse, F1)
     *
     * Pas quand `agency_id` n'a pas été SÉLECTIONNÉ : `fields[properties]=id,title,slug&include=agency`
     * fait charger la relation par spatie à partir d'une clé absente, donc à `null`. La croire,
     * c'était conclure « pas d'agence, pas de filigrane », et servir la conversion nue.
     * `relationLoaded()` dit qu'une valeur est là, jamais qu'elle est juste.
     *
     * Pas non plus quand la relation ne correspond pas à la clé (agence supprimée en douceur,
     * relation posée à la main) : le lot, qui lit par `properties.id`, tranche alors.
     */
    public function agencyRelationIsReliable(): bool
    {
        if (! $this->relationLoaded('agency') || ! array_key_exists('agency_id', $this->getAttributes())) {
            return false;
        }

        $agency = $this->getRelation('agency');

        return $agency === null
            ? $this->getAttributes()['agency_id'] === null
            : (int) $agency->getKey() === (int) $this->getAttributes()['agency_id'];
    }

    /** Rattache le lot de la liste dont ce bien fait partie (`WatermarkRequirement::attach()`). */
    public function useWatermarkRequirement(WatermarkRequirement $requirement): void
    {
        $this->watermarkRequirement = $requirement;
    }

    /**
     * TCK-356 — la liste UNIQUE des conversions de `photos` à filigraner.
     *
     * Elle vaut « toutes les conversions déclarées ci-dessous », et pas un
     * sous-ensemble : `PropertyResource::originalUrlFor()` sert la plus grande
     * d'entre elles à tout appelant sans `viewRaw` (TCK-106). Une conversion
     * absente de cette liste part donc au public SANS filigrane.
     *
     * Elle était écrite en dur à deux endroits — `ApplyWatermarkOnConversionListener`
     * et `RegenerateAgencyWatermarksJob` — qui devaient dire la même chose sans que
     * rien ne l'impose. `PropertyMediaConversionsTest` compare désormais cette liste
     * aux conversions réellement enregistrées : ajouter l'une sans l'autre est rouge.
     *
     * @return list<string>
     */
    public static function watermarkedConversions(): array
    {
        return ['thumbnail', 'preview', 'full'];
    }

    public function registerMediaConversions(?Media $media = null): void
    {
        // TCK-539 — QUI est synchrone. Sur R2, chaque conversion synchrone coûte dans la
        // requête d'upload un encodage et une écriture distante, par photo envoyée.
        //
        // · `thumbnail` reste SYNCHRONE : la console l'affiche dès le retour de l'upload
        //   (`MediaManager.tsx`, relu par `PropertyMediaPanel` juste après l'envoi).
        // · `preview` et `full` partent en file `media` (`worker-media`) : ce sont les
        //   deux encodages lourds, et rien ne les lit dans la seconde qui suit l'upload.
        //
        // Le filigrane n'en dépend pas : il suit `ConversionHasBeenCompletedEvent`, émis
        // après l'écriture de chaque conversion, synchrone ou en file. Tant que `preview`
        // n'est pas produite, son URL rend 404 — jamais l'original (TCK-106).
        $thumbnail = $this->addMediaConversion('thumbnail')->width(300)->height(300)->nonQueued();
        $preview = $this->addMediaConversion('preview')->width(800)->height(600)->queued();

        // TCK-356 — `full` est le PLAFOND PUBLIC, pas un confort : le fichier source
        // n'est servi qu'au détenteur de `viewRaw`. 800 px ne couvraient que 33 % de
        // la grande tuile de la fiche en DPR 2.
        //
        // ⚠ `Fit::Max` et non `->width(1600)` : mesuré, `width()` AGRANDIT. Une source
        // de 800 px rendait un `full` de 1600 px — deux fois le poids pour zéro détail,
        // et le parc local (des vignettes de seed de 128 px) aurait été régénéré en
        // placards de 1600 px. `Fit::Max` = `PreserveAspectRatio` + `DoNotUpsize`
        // (`Spatie\Image\Enums\Fit::calculateSize`). Hauteur laissée nulle : elle vaut
        // alors celle de la source, donc seule la largeur contraint et rien n'est
        // recadré — les photos de biens n'ont pas un ratio unique.
        //
        // Le plafond public vaut donc `min(1600, largeur de la source)`.
        $full = $this->addMediaConversion('full')->fit(Fit::Max, 1600)->queued();

        // TCK-585 — en WebP, servies telles quelles par le front, sans Transformations. Le
        // format se décide PAR MÉDIA : une photo antérieure au marqueur garde le format de sa
        // source, sinon son URL viserait un `.webp` qui n'existe pas (`PhotoConversionFormat`).
        if (PhotoConversionFormat::isWebp($media)) {
            foreach ([$thumbnail, $preview, $full] as $conversion) {
                $conversion->format('webp')->quality(PhotoConversionFormat::QUALITY);
            }
        }
    }

    public function owner(): BelongsTo
    {
        return $this->belongsTo(User::class, 'user_id');
    }

    /**
     * TCK-1000 (ADR-0036, amendement du 2026-10-19, voie 2) — le profil `draft` du bailleur invité
     * pour qui le bien a été saisi. Effacé à l'acceptation, à la révocation et à l'expiration.
     */
    public function pendingOwnerProfile(): BelongsTo
    {
        return $this->belongsTo(OwnerProfile::class, 'pending_owner_profile_id');
    }

    /**
     * TCK-597 (ADR-0043 §4, §5) — exécute `$callback` en passant outre le verrou plateforme et la
     * modération d'agence de {@see PropertyObserver::updating()}.
     *
     * Son SEUL appelant est `PropertyModerationService::approve` : l'approbation est la décision
     * que la modération attend, elle ne peut pas être réécrite en `pending_review` par la règle
     * qu'elle tranche. Le drapeau ne survit pas à l'appel, exception comprise.
     *
     * @template T
     *
     * @param  callable(): T  $callback
     * @return T
     */
    public static function withoutModerationGate(callable $callback): mixed
    {
        $previous = self::$moderationGateBypassed;
        self::$moderationGateBypassed = true;

        try {
            return $callback();
        } finally {
            self::$moderationGateBypassed = $previous;
        }
    }

    public static function moderationGateBypassed(): bool
    {
        return self::$moderationGateBypassed;
    }

    /** TCK-597 — le bien est verrouillé par la plateforme (masqué ou supprimé sur signalement). */
    public function isUnderPlatformHold(): bool
    {
        return $this->platform_hold_at !== null;
    }

    /**
     * TCK-4020 (P348.01 ; ADR-0044, amendement du 2026-12-26) — `rejection_reason` tel que le bailleur et l'agence le
     * lisent. Sous le verrou de la plateforme, la colonne porte la précision de l'opérateur, qui reste à la console :
     * elle se tait. Un refus écrit APRÈS le verrou (`PropertyModerationService::reject()`) l'est pour l'auteur : il se lit.
     */
    public function motifDeRefusPourLAgence(): ?string
    {
        $motif = $this->getAttributes()['rejection_reason'] ?? null;
        if ($motif === null) {
            return null;
        }
        // Une lecture à champs choisis ne charge pas le verrou : le doute se lève en base, il ne sert pas la précision.
        $bien = array_key_exists('platform_hold_at', $this->getAttributes()) && array_key_exists('rejected_at', $this->getAttributes())
            ? $this
            : self::withTrashed()->withoutGlobalScopes()->select(['id', 'platform_hold_at', 'rejected_at'])->whereKey($this->getKey())->first();
        $retenu = $bien === null
            || ($bien->platform_hold_at !== null && $bien->rejected_at?->isAfter($bien->platform_hold_at) !== true);

        return $retenu ? null : (string) $motif;
    }

    public function platformHoldBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'platform_hold_by_id');
    }

    /** TCK-633 lot F (ADR-0061 §5). */
    public function boosts(): HasMany
    {
        return $this->hasMany(PropertyBoost::class);
    }

    /**
     * TCK-2703 — la période d'une location : celle qu'on lui donne, sinon `monthly`, la cadence
     * courante du marché. Une vente n'en reçoit pas. Une seule écriture de la règle : le crochet
     * `saving` du modèle, et les seeders qui écrivent sous `withoutEvents()` (sans elle, 381 biens
     * en location sur 451 de la base de démo n'avaient pas de période, et sortaient de
     * l'occupation et des filtres « au mois »).
     *
     * @param  array<string, mixed>  $attributes
     * @return array<string, mixed>
     */
    public static function avecPeriodeParDefaut(array $attributes): array
    {
        $contract = $attributes['contract_type'] ?? null;
        $estLocation = $contract === ContractType::Rent || $contract === ContractType::Rent->value;

        if ($estLocation && ($attributes['rent_period'] ?? null) === null) {
            $attributes['rent_period'] = RentPeriod::Monthly;
        }

        return $attributes;
    }

    public function agency(): BelongsTo
    {
        return $this->belongsTo(Agency::class);
    }

    public function parent(): BelongsTo
    {
        return $this->belongsTo(self::class, 'parent_id');
    }

    public function children(): HasMany
    {
        return $this->hasMany(self::class, 'parent_id');
    }

    public function address(): MorphOne
    {
        return $this->morphOne(Address::class, 'addressable');
    }

    public function tags(): MorphToMany
    {
        return $this->morphToMany(Tag::class, 'taggable');
    }

    /**
     * TCK-633 (D9) — les étiquettes qu'une fiche PUBLIQUE montre ({@see Tag::scopeVisiblesSurUneFiche}) :
     * c'est ce que la recherche indexe ({@see toSearchableArray()}). Lecture seule — on écrit par `tags()`.
     */
    public function tagsVisibles(): MorphToMany
    {
        return $this->tags()->visiblesSurUneFiche();
    }

    public function collaborators(): HasMany
    {
        return $this->hasMany(PropertyCollaborator::class);
    }

    /** TCK-633 (lot C) — les contacts sur place, dans l'ordre choisi (3 au plus). */
    public function contacts(): HasMany
    {
        return $this->hasMany(PropertyContact::class)->orderBy('position');
    }

    /** TCK-596 (ADR-0041) — plages `[starts_on, ends_on)` non réservables. */
    public function unavailabilities(): HasMany
    {
        return $this->hasMany(PropertyUnavailability::class);
    }

    /** TCK-596 (ADR-0041) — flux iCal externes importés. */
    public function calendarFeeds(): HasMany
    {
        return $this->hasMany(PropertyCalendarFeed::class);
    }

    public function bookings(): HasMany
    {
        return $this->hasMany(Booking::class);
    }

    public function leases(): HasMany
    {
        return $this->hasMany(Lease::class);
    }

    /**
     * TCK-2637 — le bail qui occupe le bien aujourd'hui, le plus récent s'il y en a plusieurs (lots) :
     * {@see Occupation::current()}, la règle de l'occupation du tableau de bord.
     */
    public function currentLease(): HasOne
    {
        return $this->hasOne(Lease::class)->current();
    }

    public function visits(): HasMany
    {
        return $this->hasMany(PropertyVisit::class);
    }

    public function reviews(): MorphMany
    {
        return $this->morphMany(Review::class, 'reviewable');
    }

    public function priceHistory(): HasMany
    {
        return $this->hasMany(PropertyPriceHistory::class)->latest('changed_at');
    }

    public function maintenanceRequests(): HasMany
    {
        return $this->hasMany(MaintenanceRequest::class);
    }

    public function documents(): MorphMany
    {
        return $this->morphMany(Document::class, 'documentable');
    }

    public function favorites(): HasMany
    {
        return $this->hasMany(Favorite::class);
    }

    public function approvedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by_user_id');
    }

    public function rejectedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'rejected_by_user_id');
    }
}
