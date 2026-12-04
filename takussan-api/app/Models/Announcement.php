<?php

namespace App\Models;

use App\Http\Filters\TypedExactFilter;
use App\Models\Bases\AbstractModel;
use App\Models\Bases\Auditable;
use App\Models\Enums\AnnouncementSeverity;
use App\Models\Enums\AnnouncementState;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Announcement extends AbstractModel
{
    use Auditable;

    protected $fillable = [
        'title',
        'body',
        'severity',
        'segment',
        'starts_at',
        'ends_at',
        'is_active',
        'created_by',
        // TCK-3054 — l'arrêt, posé par `deactivate`, effacé par `resume` ou une remise en diffusion.
        'stopped_at',
        'stopped_by_id',
    ];

    protected $casts = [
        'title' => 'array',
        'body' => 'array',
        'severity' => AnnouncementSeverity::class,
        'segment' => 'array',
        'starts_at' => 'datetime',
        'ends_at' => 'datetime',
        'is_active' => 'boolean',
        'stopped_at' => 'datetime',
    ];

    protected static array $requestFilterable = ['is_active', 'severity'];

    /** TCK-1411 (P151.03) — les filtres exacts typés que leur nom ne dit pas (`TypedExactFilter`). */
    protected static array $requestFilterableTypes = ['is_active' => TypedExactFilter::BOOLEEN];

    protected static array $requestSortable = ['id', 'starts_at', 'ends_at', 'created_at', 'updated_at'];

    protected static array $requestLoadable = ['creator'];

    /** TCK-3054 — `include=dismissalsCount` : « fermée par N personnes ». */
    protected static array $requestCountable = ['dismissals'];

    protected static array $queryFields = [
        'id',
        'title',
        'body',
        'severity',
        'segment',
        'starts_at',
        'ends_at',
        'is_active',
        'created_by',
        'stopped_at',
        'stopped_by_id',
        'created_at',
        'updated_at',
    ];

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function dismissals(): HasMany
    {
        return $this->hasMany(AnnouncementDismissal::class);
    }

    /**
     * TCK-3054 — l'état, dérivé au serveur, ICI seulement. L'arrêt prime ; un `is_active` faux
     * jamais arrêté est un brouillon ; puis la fenêtre (`scopeCurrentlyVisible()`).
     *
     * `null` quand la ligne a été lue sans les colonnes qu'il lit (sparse fieldsets) : mieux vaut
     * pas d'état qu'un état faux.
     */
    public function state(): ?AnnouncementState
    {
        foreach (['is_active', 'starts_at', 'ends_at', 'stopped_at'] as $colonne) {
            if (! array_key_exists($colonne, $this->getAttributes())) {
                return null;
            }
        }

        return match (true) {
            $this->stopped_at !== null => AnnouncementState::Stopped,
            ! $this->is_active => AnnouncementState::Draft,
            $this->starts_at->isFuture() => AnnouncementState::Scheduled,
            $this->ends_at !== null && ! $this->ends_at->isFuture() => AnnouncementState::Ended,
            default => AnnouncementState::Live,
        };
    }

    public function stoppedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'stopped_by_id');
    }

    public function scopeCurrentlyVisible(Builder $query): Builder
    {
        return $query
            ->where('is_active', true)
            ->where('starts_at', '<=', now())
            ->where(fn (Builder $q) => $q->whereNull('ends_at')->orWhere('ends_at', '>', now()));
    }
}
