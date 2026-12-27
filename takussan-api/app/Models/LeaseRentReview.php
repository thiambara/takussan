<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Services\Lease\RentReviewService;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * TCK-4093 (P393.01, ADR-0175) — une révision du loyer d'un bail : l'ancien loyer, le nouveau, la date d'effet et le motif.
 * L'échéancier, la date de la prochaine révision et l'historique du loyer la relisent ; le journal d'activité, purgé à
 * 12 mois, ne le permettait pas. Ne s'écrit que par {@see RentReviewService}, jamais corrigée.
 */
class LeaseRentReview extends AbstractModel
{
    protected $fillable = [
        'lease_id', 'reviewed_by_id', 'old_rent', 'new_rent', 'effective_date', 'reason', 'variation_pct', 'forced',
    ];

    protected $casts = [
        'old_rent' => 'decimal:2',
        'new_rent' => 'decimal:2',
        'effective_date' => 'date',
        'variation_pct' => 'decimal:2',
        'forced' => 'boolean',
    ];

    public function lease(): BelongsTo
    {
        return $this->belongsTo(Lease::class);
    }

    public function reviewedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by_id');
    }
}
