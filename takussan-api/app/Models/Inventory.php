<?php

namespace App\Models;

use App\Http\Filters\TypedExactFilter;
use App\Models\Bases\AbstractModel;
use App\Models\Contracts\HasAuditAgency;
use App\Models\Enums\InventoryCondition;
use App\Models\Enums\InventoryStatus;
use App\Models\Enums\InventoryType;
use App\Services\Media\PdfImageEmbedder;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Spatie\Image\Enums\Fit;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class Inventory extends AbstractModel implements HasAuditAgency, HasMedia
{
    use HasFactory, InteractsWithMedia, SoftDeletes;

    protected $fillable = [
        'lease_id', 'property_id', 'type', 'conducted_by', 'tenant_id',
        'conducted_at', 'status', 'general_condition', 'rooms', 'notes',
        'tenant_signed', 'tenant_signed_at', 'tenant_signature_data', 'tenant_signature_hash',
        'owner_signed', 'owner_signed_at', 'owner_signature_data', 'owner_signature_hash',
        'signed_at', 'metadata',
        // TCK-596 — qui a signé pour le bailleur, pour le compte de qui, et l'empreinte figée.
        'owner_signed_by_user_id', 'owner_signed_on_behalf_of_user_id', 'traceability_hash',
        // TCK-2646 (ADR-0098 §5) — la trace de la signature du locataire, et l'entrée reprise par une sortie.
        'tenant_signature_method', 'tenant_signed_via_user_id', 'tenant_otp_channel', 'tenant_otp_destination',
        'tenant_signed_ip', 'entry_inventory_id',
        // TCK-2913 (ADR-0098, amendement) — la trace de la signature du bailleur, et l'envoi du PDF.
        'owner_signature_method', 'owner_signed_via_user_id', 'owner_otp_channel', 'owner_otp_destination',
        'owner_signed_ip', 'pdf_sent_at', 'pdf_sent_to',
    ];

    /** TCK-2646 — la signature recueillie depuis le compte du locataire, et celle recueillie sur place. */
    public const TENANT_METHOD_DRAWN = 'drawn';

    public const TENANT_METHOD_ONSITE_OTP = 'onsite_otp';

    /** TCK-2913 — les mêmes voies pour la signature du bailleur (`owner_signature_method`). */
    public const OWNER_METHOD_DRAWN = 'drawn';

    public const OWNER_METHOD_ONSITE_OTP = 'onsite_otp';

    /**
     * TCK-2982 (ADR-0132 § 5, ADR-0098 § 5) — la signature dessinée par la partie ELLE-MÊME, depuis un lien
     * d'action, sans session, et prouvée par un code à 6 chiffres envoyé par SMS au numéro du lien : canal et
     * numéro masqué dans `*_otp_*`, comme la voie sur place ; jamais le code.
     */
    public const TENANT_METHOD_LINK_OTP = 'link_otp';

    public const OWNER_METHOD_LINK_OTP = 'link_otp';

    /**
     * TCK-3553 (ADR-0098, amendement du 2026-12-24 § 2) — tout ce qu'une signature écrit : effacé quand l'état des
     * lieux revient en brouillon (`InventoryService::returnToDraft`). Une colonne neuve de signature s'ajoute ici.
     */
    public const COLONNES_DES_SIGNATURES = [
        'tenant_signed', 'tenant_signed_at', 'tenant_signature_data', 'tenant_signature_hash', 'tenant_signature_method',
        'tenant_signed_via_user_id', 'tenant_otp_channel', 'tenant_otp_destination', 'tenant_signed_ip',
        'owner_signed', 'owner_signed_at', 'owner_signature_data', 'owner_signature_hash', 'owner_signature_method',
        'owner_signed_by_user_id', 'owner_signed_on_behalf_of_user_id', 'owner_signed_via_user_id',
        'owner_otp_channel', 'owner_otp_destination', 'owner_signed_ip',
    ];

    /**
     * Raw signature payloads stay on the model for template rendering but are
     * never serialised in JSON responses — only the SHA-256 hash + timestamp
     * travel over the wire. Access them explicitly via `$inventory->getAttributes()`
     * or `$inventory->makeVisible([...])` when needed (e.g. PDF view).
     */
    protected $hidden = [
        'tenant_signature_data',
        'owner_signature_data',
        // TCK-2646 (ADR-0042 §3, ADR-0098 §5) — l'IP de la signature sur place ne sort jamais de l'API.
        'tenant_signed_ip',
        // TCK-2913 — de même pour celle du bailleur.
        'owner_signed_ip',
    ];

    protected $casts = [
        'type' => InventoryType::class,
        'status' => InventoryStatus::class,
        'general_condition' => InventoryCondition::class,
        'conducted_at' => 'datetime',
        'tenant_signed' => 'boolean',
        'tenant_signed_at' => 'datetime',
        'owner_signed' => 'boolean',
        'owner_signed_at' => 'datetime',
        'signed_at' => 'datetime',
        // TCK-2913
        'pdf_sent_at' => 'datetime',
        'pdf_sent_to' => 'array',
        'rooms' => 'array',
        'metadata' => 'array',
    ];

    protected static array $requestFilterable = ['lease_id', 'property_id', 'type', 'conducted_by', 'tenant_id', 'status', 'general_condition'];

    /** TCK-1411 (P151.03) — les filtres exacts typés que leur nom ne dit pas (`TypedExactFilter`). */
    protected static array $requestFilterableTypes = ['conducted_by' => TypedExactFilter::IDENTIFIANT];

    protected static array $requestSortable = ['id', 'created_at', 'conducted_at', 'status', 'signed_at'];

    protected static array $requestLoadable = ['lease', 'property', 'conductor', 'tenant'];

    protected static array $queryFields = [
        'id', 'lease_id', 'property_id', 'type', 'conducted_by', 'tenant_id',
        'conducted_at', 'status', 'general_condition',
        'tenant_signed', 'tenant_signed_at', 'tenant_signature_hash',
        'owner_signed', 'owner_signed_at', 'owner_signature_hash',
        'owner_signed_by_user_id', 'owner_signed_on_behalf_of_user_id', 'traceability_hash',
        // TCK-2646 — jamais `tenant_signed_ip`.
        'tenant_signature_method', 'tenant_signed_via_user_id', 'tenant_otp_channel', 'tenant_otp_destination',
        'entry_inventory_id',
        // TCK-2913 — jamais `owner_signed_ip`.
        'owner_signature_method', 'owner_signed_via_user_id', 'owner_otp_channel', 'owner_otp_destination',
        'pdf_sent_at',
        'signed_at', 'created_at', 'updated_at',
    ];

    public function registerMediaCollections(): void
    {
        // Privées (ADR-0029 §3, décision TCK-538) : l'intérieur d'un logement occupé, pièce d'un
        // état des lieux contractuel. Aucun écran public ne les affiche.
        $this->addMediaCollection('photos');
        $this->addMediaCollection('room_photos');
    }

    /**
     * TCK-1425 (P143.03) — la réduction que `PdfImageEmbedder` faisait de l'original à CHAQUE
     * téléchargement du PDF (≈ 0,45 s par photo), produite une fois, en file `media`, et prise
     * avant l'original. Mêmes largeur et qualité qu'au rendu : le PDF ne change pas.
     */
    public function registerMediaConversions(?Media $media = null): void
    {
        $this->addMediaConversion('preview')
            ->fit(Fit::Max, PdfImageEmbedder::MAX_WIDTH, PdfImageEmbedder::MAX_WIDTH)
            ->format('jpg')
            ->quality(70)
            ->performOnCollections('room_photos')
            ->queued();
    }

    /** TCK-4024 (ADR-0044) — l'agence d'une activité sur cet état des lieux : celle du bail, sinon du bien, supprimés compris. */
    public function auditAgencyId(): ?int
    {
        $agence = $this->lease()->withTrashed()->value('agency_id') ?? $this->property()->withTrashed()->value('agency_id');

        return $agence !== null ? (int) $agence : null;
    }

    public function lease(): BelongsTo
    {
        return $this->belongsTo(Lease::class);
    }

    /**
     * TCK-2655 — le PDF d'un état des lieux existe une fois signé : `signed_at` posé, ou les deux
     * signatures recueillies. La condition de `InventoryController::downloadPdf`, et celle du coffre.
     */
    public function pdfAvailable(): bool
    {
        return $this->signed_at !== null || ($this->tenant_signed && $this->owner_signed);
    }

    /**
     * TCK-2764 4a (décision du porteur du 2026-11-13) — un état des lieux ENGAGÉ : sorti du brouillon
     * (envoyé en signature, signé, contesté), ou portant une signature, quelle qu'elle soit. Un état des
     * lieux engagé refuse l'abandon de son brouillon de bail (`lease.abandon_has_inventory`) ; un brouillon
     * jamais signé part avec lui (`LeaseService::abandonDraft()`). Le seul lecteur de la règle : la fiche
     * du bail (`has_inventory`) et l'abandon l'appellent tous deux.
     */
    public function engage(): bool
    {
        return $this->status !== InventoryStatus::Draft
            || $this->tenant_signed
            || $this->owner_signed
            || $this->tenant_signed_at !== null
            || $this->owner_signed_at !== null
            || $this->signed_at !== null;
    }

    /** TCK-2655 — {@see self::pdfAvailable()} en requête. */
    public function scopePdfAvailable(Builder $query): Builder
    {
        return $query->where(fn (Builder $q) => $q
            ->whereNotNull($q->qualifyColumn('signed_at'))
            ->orWhere(fn (Builder $both) => $both->where($q->qualifyColumn('tenant_signed'), true)->where($q->qualifyColumn('owner_signed'), true)));
    }

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }

    public function conductor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'conducted_by');
    }

    public function tenant(): BelongsTo
    {
        return $this->belongsTo(Customer::class, 'tenant_id');
    }

    /** TCK-2648 — le membre du personnel sur l'appareil duquel le locataire a signé (`onsite_otp`). */
    public function tenantSignedVia(): BelongsTo
    {
        return $this->belongsTo(User::class, 'tenant_signed_via_user_id');
    }

    /** TCK-2648 — qui a signé pour le bailleur (lui-même, ou le personnel pour son compte). */
    public function ownerSignedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_signed_by_user_id');
    }

    /** TCK-2913 — le membre du personnel qui a recueilli sur son appareil la signature du bailleur. */
    public function ownerSignedVia(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_signed_via_user_id');
    }

    /** TCK-2648 — le bailleur pour le compte de qui le personnel a signé (nul : il a signé lui-même). */
    public function ownerSignedOnBehalfOf(): BelongsTo
    {
        return $this->belongsTo(User::class, 'owner_signed_on_behalf_of_user_id');
    }

    /** TCK-2646 — pour une sortie : l'entrée signée dont elle reprend les pièces et les états d'entrée. */
    public function entryInventory(): BelongsTo
    {
        return $this->belongsTo(self::class, 'entry_inventory_id');
    }
}
