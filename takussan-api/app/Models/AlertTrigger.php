<?php

namespace App\Models;

use App\Domain\Alerts\AlertableEvents;
use App\Models\Bases\AbstractModel;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\MassPrunable;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * TCK-3034 (ADR-0142 § 7) — un DÉCLENCHEMENT d'alerte : une activité alertable qui a trouvé au moins une règle
 * active, ses envois ({@see AlertDelivery}), son acquittement (« vu par … à … ») et, pour une alerte d'état
 * ({@see AlertableEvents::isState()}), sa résolution — `auto` quand l'état revient, `superseded` quand un
 * déclenchement plus récent du même événement le remplace.
 *
 * Purgé 180 jours après `triggered_at` par `model:prune` (`routes/console.php`).
 */
class AlertTrigger extends AbstractModel
{
    use HasFactory;
    use MassPrunable;

    public const RETENTION_DAYS = 180;

    public const STATE_TO_SEE = 'to_see';

    public const STATE_SEEN = 'seen';

    public const STATE_RESOLVED = 'resolved';

    public const RESOLUTION_AUTO = 'auto';

    public const RESOLUTION_SUPERSEDED = 'superseded';

    protected $fillable = [
        'event',
        'activity_id',
        'subject_type',
        'subject_id',
        'detail',
        'triggered_at',
        'acknowledged_at',
        'acknowledged_by_id',
        'resolved_at',
        'resolution',
    ];

    protected $casts = [
        'detail' => 'array',
        'triggered_at' => 'datetime',
        'acknowledged_at' => 'datetime',
        'resolved_at' => 'datetime',
    ];

    public function prunable(): Builder
    {
        return static::query()->where('triggered_at', '<', now()->subDays(self::RETENTION_DAYS));
    }

    public function deliveries(): HasMany
    {
        return $this->hasMany(AlertDelivery::class);
    }

    public function acknowledgedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'acknowledged_by_id');
    }

    public function activity(): BelongsTo
    {
        return $this->belongsTo(Activity::class, 'activity_id');
    }

    public function state(): string
    {
        return match (true) {
            $this->resolved_at !== null => self::STATE_RESOLVED,
            $this->acknowledged_at !== null => self::STATE_SEEN,
            default => self::STATE_TO_SEE,
        };
    }
}
