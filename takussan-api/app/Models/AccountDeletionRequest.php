<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Enums\AccountDeletionOrigin;
use App\Services\Admin\TempsDeMaintenance;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * TCK-080 — pending RGPD deletion request.
 *
 * Lives between `requestDeletion()` (creates the row, schedules
 * `requested_at + ACCOUNT_DELETION_GRACE_DAYS`) and `executeDeletion()`
 * (sets `executed_at`, kicks off anonymization). On cancellation the row
 * is deleted outright — only one pending request per user (enforced by
 * the UNIQUE on `user_id`).
 */
class AccountDeletionRequest extends AbstractModel
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'requested_at',
        'scheduled_for',
        'reason',
        'reason_code',
        'executed_at',
        'reminder_sent_at',
        'origin',
        'decided_by_id',
    ];

    protected function casts(): array
    {
        return [
            'requested_at' => 'datetime',
            'scheduled_for' => 'datetime',
            'executed_at' => 'datetime',
            'reminder_sent_at' => 'datetime',
            'origin' => AccountDeletionOrigin::class,
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** TCK-3908 — l'opérateur qui a décidé l'effacement ; nul quand la personne l'a demandé. */
    public function decidedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'decided_by_id');
    }

    /** TCK-3908 (P334.04) — décidé par la plateforme. Une origine inconnue se lit comme une demande de la personne. */
    public function decidedByPlatform(): bool
    {
        return $this->origin === AccountDeletionOrigin::Platform;
    }

    public function isPending(): bool
    {
        return $this->executed_at === null;
    }

    /**
     * TCK-3482 (ADR-0147) — l'instant de l'effacement, et la fin du droit d'annuler : `scheduled_for`, repoussé du temps
     * d'une fenêtre de maintenance où il est tombé. `account:execute-deletions` l'écrit ensuite dans la colonne.
     */
    public function terme(): ?CarbonInterface
    {
        if ($this->scheduled_for === null || $this->executed_at !== null) {
            return $this->scheduled_for;
        }

        return app(TempsDeMaintenance::class)->echeanceRendue($this->scheduled_for);
    }

    public function daysRemaining(): int
    {
        $terme = $this->terme();
        if (! $terme) {
            return 0;
        }

        return max(0, (int) ceil(now()->floatDiffInDays($terme, false)));
    }
}
