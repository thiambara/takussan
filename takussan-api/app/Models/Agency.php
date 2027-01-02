<?php

namespace App\Models;

use App\Domain\Settings\AgencySettings;
use App\Http\Filters\TypedExactFilter;
use App\Models\Bases\AbstractModel;
use App\Models\Bases\Auditable;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\AgencyUpgradeRequestStatus;
use App\Models\Enums\Currency;
use App\Observers\AgencyBoostObserver;
use App\Services\Pdf\DocumentPdfService;
use App\Support\MemoDeLecture;
use Illuminate\Database\Eloquent\Attributes\ObservedBy;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Database\Eloquent\Relations\MorphMany;
use Illuminate\Database\Eloquent\Relations\MorphOne;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Arr;
use Illuminate\Support\Str;
use Laravel\Scout\Searchable;
use LemonSqueezy\Laravel\Billable as LemonSqueezyBillable;
use Spatie\Image\Enums\Fit;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

/** TCK-633 lot F (ADR-0061 §8) — suspendre ou réactiver l'espace met en pause ou reprend ses boosts. */
#[ObservedBy([AgencyBoostObserver::class])]
class Agency extends AbstractModel implements HasMedia
{
    // TCK-079: Lemon Squeezy `Billable` makes Agency the scope used to
    // create checkouts (`$agency->checkout(...)->withCustomPrice(...)`).
    use Auditable, HasFactory, InteractsWithMedia, LemonSqueezyBillable, Searchable, SoftDeletes;

    /**
     * TCK-601 — liste blanche du journal : jamais `metadata` (dont `legal_info`), ni les coordonnées.
     * Raccord TCK-594 : ses mentions légales y sont (le NINEA d'une agence est public, décision du
     * 2026-10-08). Le seuil d'approbation n'y est pas : son service écrit lui-même
     * `agency_payout_threshold_changed`, avec l'ancienne et la nouvelle valeur.
     */
    public const AUDIT_ONLY = [
        'commission_rate', 'status', 'kind', 'is_verified',
        'moderation_required', 'bank_csv_mapping', 'primary_admin_id',
        'legal_name', 'ninea', 'rccm', 'legal_address', 'default_tax_rate',
        // TCK-2504 (décision de la session, 2026-11-09) — les réglages, dont les moyens de paiement
        // hors ligne que les locataires lisent sur leurs liens : les changer en silence est la
        // fraude par détournement de paiement que le journal doit voir.
        'settings',
    ];

    protected $fillable = [
        'name', 'slug', 'kind', 'license_number', 'description',
        'email', 'phone', 'website', 'commission_rate', 'currency',
        'founded_at', 'is_verified', 'verified_at',
        'primary_admin_id', 'status', 'metadata', 'settings',
        'moderation_required', 'bank_csv_mapping',
        // TCK-594 (ADR-0039 §5, §7) — TVA par défaut et mentions légales (personne morale :
        // imprimées sur chaque facture). Le seuil d'approbation n'est PAS ici : il ne s'écrit que
        // par `PayoutApprovalThreshold` (capacité, deux approbateurs, trace).
        'default_tax_rate',
        'legal_name', 'ninea', 'rccm', 'legal_address',
        // TCK-2518 — la vitrine de la fiche publique. `median_response_minutes` n'est PAS ici : son
        // seul écrivain est le job nocturne `RefreshDirectoryResponseTimes`.
        'tagline', 'highlights', 'showcase_property_ids',
        // TCK-2576 — le numéro WhatsApp de l'agence (E.164, `TelephoneSaisi`), jamais celui de l'admin.
        'phone_whatsapp',
        // TCK-3033 (ADR-0141 § 7) — le profil Google Business, hôtes en liste fermée (`ProfilGoogleBusiness`).
        'google_business_url',
    ];

    protected $casts = [
        'founded_at' => 'date',
        'is_verified' => 'boolean',
        'verified_at' => 'datetime',
        'commission_rate' => 'decimal:2',
        'average_rating' => 'decimal:2',
        'kind' => AgencyKind::class,
        'status' => AgencyStatus::class,
        'currency' => Currency::class,
        'metadata' => 'array',
        'settings' => 'array',
        // TCK-3022 (ADR-0141 § 4) — les slugs quittés, écrits par `booted()` seul.
        'former_slugs' => 'array',
        'moderation_required' => 'boolean',
        'bank_csv_mapping' => 'array',
        'payout_approval_threshold' => 'decimal:2',
        'default_tax_rate' => 'decimal:2',
        // VERIF-594 M-2 — un relâchement du seuil en attente d'un second détenteur.
        'pending_payout_threshold' => 'decimal:2',
        'pending_payout_threshold_requested_at' => 'datetime',
        // TCK-2518 — la vitrine de l'annuaire public.
        'highlights' => 'array',
        'showcase_property_ids' => 'array',
        'median_response_minutes' => 'integer',
        // TCK-2937 (ADR-0125) — l'ouverture en libre-service depuis l'orientation. Hors de
        // `$fillable` : seul `OwnAgencyOpeningService` l'écrit (`forceFill`).
        'self_opened_at' => 'datetime',
    ];

    protected $attributes = [
        'currency' => 'XOF',
    ];

    protected static array $requestFilterable = ['status', 'kind', 'is_verified', 'primary_admin_id'];

    /** TCK-1411 (P151.03) — les filtres exacts typés que leur nom ne dit pas (`TypedExactFilter`). */
    protected static array $requestFilterableTypes = ['is_verified' => TypedExactFilter::BOOLEEN];

    protected static array $requestSortable = ['id', 'name', 'created_at', 'founded_at'];

    protected static array $requestLoadable = ['primaryAdmin', 'addresses'];

    protected static array $requestCountable = ['properties'];

    protected static array $requestSearchFields = ['name', 'email', 'license_number'];

    protected static array $queryFields = [
        'id', 'name', 'slug', 'kind', 'license_number', 'description',
        'email', 'phone', 'website', 'commission_rate', 'currency',
        'founded_at', 'is_verified', 'status', 'moderation_required', 'created_at', 'updated_at',
        // TCK-594 (ADR-0039 §4, §7) — l'écran des réglages les relit ; `AgencyResource` les rend déjà.
        'payout_approval_threshold', 'default_tax_rate', 'legal_name', 'ninea', 'rccm', 'legal_address',
        // TCK-987 (P58.02) — la clé de `primaryAdmin`, que `AgencyResource` rend déjà.
        'primary_admin_id',
        // TCK-2518 — la vitrine de la fiche publique, que l'écran de saisie relit.
        'tagline', 'highlights', 'showcase_property_ids', 'median_response_minutes',
        // TCK-2576 — l'écran de saisie relit le numéro WhatsApp de l'agence.
        'phone_whatsapp',
        // TCK-3033 — et le profil Google Business.
        'google_business_url',
    ];

    /**
     * TCK-2576 — le numéro WhatsApp que la fiche publique de l'agence sert, ou `null` : seul un numéro
     * DÉCLARÉ par l'agence (`phone_whatsapp`) sort. Ni `phone` (la ligne du bureau, peut-être un fixe),
     * ni le numéro d'un membre : un bouton WhatsApp qui viserait un numéro hors WhatsApp mentirait.
     */
    public function numeroWhatsAppPublic(): ?string
    {
        return is_string($this->phone_whatsapp) && trim($this->phone_whatsapp) !== ''
            ? $this->phone_whatsapp
            : null;
    }

    /**
     * TCK-593 — l'agence encaisse-t-elle la pénalité de retard avec le paiement en ligne ?
     *
     * Interrupteur de comportement porté par `settings` (même motif que `watermark_enabled` ou
     * `tenant_onboarding_enabled`). **Absent = `false`** : une agence neuve ne l'a pas, et la
     * pénalité se règle alors auprès d'elle, jamais dans le checkout.
     */
    public function collectsLateFeesOnline(): bool
    {
        return $this->setting('late_fee_online_collection');
    }

    /**
     * TCK-970 (P47.08) — un réglage de `settings`, dans son type et avec son défaut, tels que les
     * déclare `AgencySettings`, la liste que lit aussi `AgencyUpdateRequest`. Une clé qu'elle ne
     * déclare pas lève : un réglage lu sans règle d'écriture ne se règle pas.
     */
    public function setting(string $key): mixed
    {
        return AgencySettings::read($this->settings, $key);
    }

    /**
     * TCK-601 — jamais `legal_info.rib_pro`, quel que soit le chemin : `include=agency` (dont
     * `GET /api/owners`) rend l'agence par `toArray()`, sans passer par `AgencyResource`.
     * La migration l'a retiré et le flip ne le recopie plus ; ceci couvre une donnée qui leur serait
     * antérieure. Le NINEA reste : c'est une mention légale publique (décision du 2026-10-08, TCK-594).
     *
     * @return array<string,mixed>
     */
    public function attributesToArray(): array
    {
        $attributes = parent::attributesToArray();

        if (is_array($attributes['metadata'] ?? null)) {
            Arr::forget($attributes['metadata'], 'legal_info.rib_pro');
        }

        return $attributes;
    }

    protected static function booted(): void
    {
        static::creating(function (self $m) {
            if (empty($m->slug)) {
                $m->slug = Str::slug($m->name).'-'.Str::random(5);
            }
        });

        // TCK-3022 (ADR-0141 § 4) — le slug quitté est gardé : `GET /api/public/agencies/{ancien}`
        // rend l'agence avec `canonical_slug`, et la fiche du front redirige. Un retour à un ancien
        // slug le retire de la liste (il redevient l'adresse, il ne redirige plus).
        static::updating(function (self $m) {
            $ancien = $m->getOriginal('slug');
            if (! $m->isDirty('slug') || ! is_string($ancien) || $ancien === '') {
                return;
            }
            $m->former_slugs = array_values(array_diff(
                array_unique([...($m->former_slugs ?? []), $ancien]),
                [$m->slug],
            ));
        });
    }

    /**
     * TCK-3022 — un slug qu'une AUTRE agence a quitté et qui redirige encore vers elle : il ne peut
     * pas être repris (`AgencyUpdateRequest`). Toutes les lignes, supprimées comprises, comme
     * l'unicité de la colonne `slug`.
     */
    public static function slugQuitteParUneAutre(string $slug, ?int $saufAgence): bool
    {
        return static::withTrashed()
            ->whereJsonContains('former_slugs', $slug)
            ->when($saufAgence !== null, fn (Builder $q) => $q->whereKeyNot($saufAgence))
            ->exists();
    }

    public function registerMediaCollections(): void
    {
        // ADR-0029 §3 : public — affiché sur la vitrine de l'agence et lu par le filigrane.
        $this->addMediaCollection('logo')->singleFile()->useDisk(config('media-library.public_disk_name'));
    }

    /**
     * TCK-1425 (P143.03) — le logo que `DocumentPdfService` réduisait depuis l'original dans
     * CHAQUE PDF de l'agence, produit une fois, en file `media`. En PNG pour garder la
     * transparence, à la largeur du rendu (TCK-1233) : le PDF ne change pas.
     */
    public function registerMediaConversions(?Media $media = null): void
    {
        $this->addMediaConversion('preview')
            ->fit(Fit::Max, DocumentPdfService::LOGO_MAX_WIDTH, DocumentPdfService::LOGO_MAX_WIDTH)
            ->format('png')
            ->quality(70)
            ->performOnCollections('logo')
            ->queued();
    }

    /**
     * TCK-281 — n'indexe que l'id et les champs de `$requestSearchFields`.
     *
     * @return array<string,mixed>
     */
    public function toSearchableArray(): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'email' => $this->email,
            'license_number' => $this->license_number,
        ];
    }

    public function shouldBeSearchable(): bool
    {
        return ! $this->trashed();
    }

    /** TCK-633 lot F (ADR-0061 §1). */
    public function creditLots(): HasMany
    {
        return $this->hasMany(CreditLot::class);
    }

    public function primaryAdmin(): BelongsTo
    {
        return $this->belongsTo(User::class, 'primary_admin_id');
    }

    public function properties(): HasMany
    {
        return $this->hasMany(Property::class);
    }

    public function customers(): HasMany
    {
        return $this->hasMany(Customer::class);
    }

    public function addresses(): MorphMany
    {
        return $this->morphMany(Address::class, 'addressable');
    }

    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    public function payouts(): HasMany
    {
        return $this->hasMany(Payout::class);
    }

    public function reviews(): MorphMany
    {
        return $this->morphMany(Review::class, 'reviewable');
    }

    public function leases(): HasMany
    {
        return $this->hasMany(Lease::class);
    }

    public function subscriptions(): HasMany
    {
        return $this->hasMany(AgencySubscription::class);
    }

    public function currentSubscription(): HasOne
    {
        return $this->hasOne(AgencySubscription::class)->whereNull('ended_at')->latestOfMany();
    }

    public function bankStatements(): HasMany
    {
        return $this->hasMany(BankStatement::class);
    }

    /**
     * TCK-1004 (P49.04) — la marque du changement de slug unique, dans `metadata`.
     */
    public const SLUG_CHANGED_AT = 'slug_changed_at';

    /**
     * TCK-1004 (P49.04) — le slug d'une agence passée en professionnelle s'édite UNE fois. La bascule
     * le garde (l'adresse « espace-de-… » a pu circuler : la fiche publique d'un bien lie
     * `/agencies/{slug}` quel que soit le `kind`) ; l'admin peut ensuite le remplacer, une seule
     * fois. La bascule se lit sur sa marque `metadata.welcome.standard_unlocked_at`.
     */
    public function slugEditableOnce(): bool
    {
        return $this->kind === AgencyKind::Standard
            && filled(data_get($this->metadata, 'welcome.standard_unlocked_at'))
            && blank(data_get($this->metadata, self::SLUG_CHANGED_AT));
    }

    /**
     * TCK-2937 (ADR-0125 § 5, § 6) — une agence ouverte en libre-service que personne de la
     * plateforme n'a JAMAIS vérifiée : elle travaille en interne, mais ne met aucun bien en ligne et
     * n'a pas de fiche publique. Les agences de la console et des passages en pro (`self_opened_at`
     * nulle) n'y sont jamais. Une fois vérifiée, elle n'y revient pas : l'échéance de la pièce
     * (`kyc:expire-dossiers`) retire `is_verified` mais garde `verified_at`, et suit la règle commune.
     */
    public function awaitsFirstVerification(): bool
    {
        return $this->self_opened_at !== null && ! $this->is_verified && $this->verified_at === null;
    }

    /**
     * TCK-2937 (ADR-0125 § 5) — la négation de {@see awaitsFirstVerification()}, en requête : ce que
     * la fiche et le portefeuille publics d'une agence peuvent montrer.
     *
     * @param  Builder<Agency>  $query
     * @return Builder<Agency>
     */
    public function scopeVisibleInPublicDirectory(Builder $query): Builder
    {
        return $query->where(fn (Builder $q) => $q
            ->whereNull($q->qualifyColumn('self_opened_at'))
            ->orWhere($q->qualifyColumn('is_verified'), true)
            ->orWhereNotNull($q->qualifyColumn('verified_at')));
    }

    public function kycDossier(): MorphOne
    {
        return $this->morphOne(KycDossier::class, 'subject');
    }

    /**
     * Toutes les demandes d'upgrade `individual → standard` jamais soumises
     * par cette agence (tous statuts confondus). Voir TCK-252.
     */
    public function upgradeRequests(): HasMany
    {
        return $this->hasMany(AgencyUpgradeRequest::class);
    }

    /**
     * Demande d'upgrade actuellement `pending` (au plus une — invariant garanti
     * par l'index unique PARTIEL `agency_upgrade_requests_one_pending_per_agency`,
     * cf. {@see AgencyUpgradeRequest}).
     *
     * ⚠ Cette ligne ajoutait « + check applicatif sur SQLite » jusqu'au
     * 2026-08-22 : ce second garde-fou a été supprimé avec SQLite (ADR-0020).
     */
    public function pendingUpgradeRequest(): HasOne
    {
        return $this->hasOne(AgencyUpgradeRequest::class)
            ->where('status', AgencyUpgradeRequestStatus::Pending->value);
    }

    /**
     * TCK-4104 — l'agence d'une règle d'accès : chaque geste d'une fiche la relisait. Une fois par requête de lecture
     * ({@see MemoDeLecture}), à chaque appel partout ailleurs. À lire, jamais à modifier.
     */
    public static function lue(int|string|null $id): ?self
    {
        return $id === null ? null : MemoDeLecture::retenir("agence:{$id}", fn (): ?self => self::query()->find((int) $id));
    }
}
