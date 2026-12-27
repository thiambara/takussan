<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Observers\AgencyObserver;
use App\Services\Agency\TempsDeSuspension;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * TCK-4093 (P393.03, ADR-0175) — une suspension d'une agence : son début, sa fin (`null` tant qu'elle dure) et son motif.
 * Ouverte et fermée par {@see AgencyObserver} au changement de statut, lue par {@see TempsDeSuspension}.
 */
class AgencySuspension extends AbstractModel
{
    protected $fillable = ['agency_id', 'started_at', 'ended_at', 'reason'];

    protected $casts = [
        'started_at' => 'datetime',
        'ended_at' => 'datetime',
    ];

    public function agency(): BelongsTo
    {
        return $this->belongsTo(Agency::class);
    }
}
