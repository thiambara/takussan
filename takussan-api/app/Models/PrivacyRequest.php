<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Bases\Auditable;
use App\Models\Enums\DataExportStatus;
use App\Models\Enums\PrivacyRequestChannel;
use App\Models\Enums\PrivacyRequestStatus;
use App\Models\Enums\PrivacyRequestType;
use App\Observers\Privacy\PrivacyRegistryObserver;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Spatie\Activitylog\Support\LogOptions;
use Spatie\MediaLibrary\HasMedia;
use Spatie\MediaLibrary\InteractsWithMedia;
use Spatie\QueryBuilder\AllowedFilter;

/**
 * TCK-601 (ADR-0044 §4) — une demande de droits (accès, rectification, opposition, effacement,
 * portabilité) et son suivi jusqu'à l'échéance légale.
 *
 * Alimenté de deux façons : à la main par le super-admin (demande reçue par courriel, par courrier),
 * et par les observateurs de `DataExport` (→ `portability`) et d'`AccountDeletionRequest`
 * (→ `erasure`, puis `withdrawn` à l'annulation — l'entrée ne disparaît jamais avec la demande).
 * La preuve de réponse est un média privé (`proof`).
 *
 * Journal `Privacy`, en liste blanche : ni le nom, ni le contact, ni le résumé de réponse — ce sont
 * des données du demandeur, et le journal se lit plus largement que le registre.
 */
class PrivacyRequest extends AbstractModel implements HasMedia
{
    use Auditable, InteractsWithMedia;

    public const LOG_NAME = 'Privacy';

    /** TCK-3081 — l'échéance se compte en jours civils à l'heure de Dakar. */
    public const DEADLINE_TIMEZONE = 'Africa/Dakar';

    /** TCK-3081 — `filter[due_within]` est borné à 1-30 jours. */
    public const DUE_WITHIN_MAX = 30;

    protected $fillable = [
        'user_id',
        'requester_name',
        'requester_contact',
        'type',
        'channel',
        'received_at',
        'due_at',
        'status',
        'answered_at',
        'response_summary',
        'handled_by',
        'data_export_id',
        'account_deletion_request_id',
    ];

    protected $casts = [
        'type' => PrivacyRequestType::class,
        'channel' => PrivacyRequestChannel::class,
        'status' => PrivacyRequestStatus::class,
        'received_at' => 'datetime',
        'due_at' => 'datetime',
        'answered_at' => 'datetime',
    ];

    protected $attributes = [
        'status' => 'received',
    ];

    protected static array $requestFilterable = ['status', 'type', 'channel', 'user_id'];

    protected static array $requestSortable = ['id', 'due_at', 'received_at', 'answered_at', 'created_at'];

    // TCK-3089 — `dataExport` et `accountDeletionRequest` ne s'ouvrent pas par `include=` : le contrôleur les charge
    // toujours (liste, fiche, mise à jour), et la ressource les lit directement.
    protected static array $requestLoadable = ['user', 'handler'];

    protected static array $queryFields = [
        'id',
        'user_id',
        'requester_name',
        'requester_contact',
        'type',
        'channel',
        'received_at',
        'due_at',
        'status',
        'answered_at',
        'response_summary',
        'handled_by',
        'data_export_id',
        'account_deletion_request_id',
        'created_at',
        'updated_at',
    ];

    protected static function booted(): void
    {
        // `due_at` se dérive de `received_at` : jamais saisi, toujours le délai de la configuration.
        static::saving(function (PrivacyRequest $request): void {
            if ($request->received_at !== null && ($request->due_at === null || $request->isDirty('received_at'))) {
                $request->due_at = self::dueFrom($request->received_at);
            }
        });
    }

    public static function dueFrom(CarbonInterface $receivedAt): CarbonInterface
    {
        return $receivedAt->copy()->addDays((int) config('privacy.rights_request_deadline_days', 30));
    }

    protected static function customQueryFilters(): array
    {
        return [
            AllowedFilter::callback('overdue', function (Builder $query, mixed $value): void {
                if (filter_var($value, FILTER_VALIDATE_BOOLEAN)) {
                    $query->overdue();
                }
            }),
            // TCK-3081 — ouvertes dont l'échéance tombe dans N jours OU est dépassée, N borné à 1-30. Une valeur non
            // entière (ou une liste) est ignorée, comme un filtre absent.
            AllowedFilter::callback('due_within', function (Builder $query, mixed $value): void {
                $days = filter_var(is_array($value) ? null : $value, FILTER_VALIDATE_INT);
                if ($days !== false) {
                    $query->dueWithin(max(1, min(self::DUE_WITHIN_MAX, $days)));
                }
            }),
        ];
    }

    public function getActivitylogOptions(): LogOptions
    {
        return LogOptions::defaults()
            ->logOnly(['type', 'channel', 'status', 'received_at', 'due_at', 'answered_at', 'handled_by', 'user_id'])
            ->logOnlyDirty()
            ->dontLogEmptyChanges()
            ->useLogName(self::LOG_NAME);
    }

    public function registerMediaCollections(): void
    {
        $this->addMediaCollection('proof')->singleFile();
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function handler(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handled_by');
    }

    /** TCK-3081 — l'export lié (préparé pour cette demande). */
    public function dataExport(): BelongsTo
    {
        return $this->belongsTo(DataExport::class);
    }

    /** TCK-3081 — la demande d'effacement liée. */
    public function accountDeletionRequest(): BelongsTo
    {
        return $this->belongsTo(AccountDeletionRequest::class);
    }

    /**
     * TCK-3081 — LE calcul de l'échéance proche, et le seul : les demandes OUVERTES dont l'échéance tombe dans
     * `$days` jours civils (à l'heure de Dakar) ou est dépassée. Le registre (`filter[due_within]`), ses
     * compteurs, l'alerte à 3 jours (`privacy:flag-due-soon`) et la file de l'accueil l'emploient.
     */
    public function scopeDueWithin(Builder $query, int $days): Builder
    {
        $limite = now(self::DEADLINE_TIMEZONE)->startOfDay()->addDays($days + 1)->utc();

        return $query->whereIn('status', [PrivacyRequestStatus::Received->value, PrivacyRequestStatus::InProgress->value])
            ->where('due_at', '<', $limite);
    }

    /** TCK-3081 — jours civils (Dakar) jusqu'à l'échéance : négatif quand elle est dépassée, `null` sans échéance. */
    public function daysLeft(): ?int
    {
        if ($this->due_at === null) {
            return null;
        }

        $aujourdhui = now(self::DEADLINE_TIMEZONE)->startOfDay();
        $echeance = $this->due_at->copy()->timezone(self::DEADLINE_TIMEZONE)->startOfDay();

        return (int) $aujourdhui->diffInDays($echeance, false);
    }

    public function scopeOverdue(Builder $query): Builder
    {
        return $query->whereIn('status', [PrivacyRequestStatus::Received->value, PrivacyRequestStatus::InProgress->value])
            ->where('due_at', '<', now());
    }

    public function isOverdue(): bool
    {
        return $this->status?->isOpen() === true && $this->due_at !== null && $this->due_at->isPast();
    }

    /**
     * P147.08 (TCK-1435) — la demande de l'application à laquelle l'entrée est liée vit encore :
     * un effacement pas encore exécuté (annulé, il est supprimé), un export en file ou en
     * préparation. C'est alors l'application qui répond l'entrée ({@see PrivacyRegistryObserver}).
     * Un export en échec ou expiré ne répondra plus : l'entrée revient à la main.
     */
    public function linkedRequestIsPending(): bool
    {
        if ($this->account_deletion_request_id !== null
            && AccountDeletionRequest::query()->whereKey($this->account_deletion_request_id)->whereNull('executed_at')->exists()) {
            return true;
        }

        return $this->data_export_id !== null
            && DataExport::query()->whereKey($this->data_export_id)
                ->whereIn('status', [DataExportStatus::Queued->value, DataExportStatus::Processing->value])
                ->exists();
    }
}
