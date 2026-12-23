<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SavedSearch extends AbstractModel
{
    use HasFactory;

    protected $fillable = [
        'user_id', 'alert_subscriber_id', 'name', 'criteria', 'notification_frequency',
        'is_active', 'last_notified_at', 'results_count', 'metadata',
    ];

    /** TCK-3313 (P271.03) — l'empreinte du jeton d'une alerte rattachée, hors de `$fillable` : {@see scopeDuJetonDOrigine()}. */
    protected $hidden = ['unsubscribe_token_hash'];

    protected $casts = [
        'criteria' => 'array',
        'is_active' => 'boolean',
        'last_notified_at' => 'datetime',
        // TCK-2507 — la dernière ouverture par le titulaire (`POST …/viewed`), pas dans `$fillable`.
        'last_viewed_at' => 'datetime',
        'metadata' => 'array',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** TCK-599 — le propriétaire sans compte ; exactement un des deux est renseigné (CHECK en base). */
    public function alertSubscriber(): BelongsTo
    {
        return $this->belongsTo(AlertSubscriber::class);
    }

    /**
     * TCK-3313 (P271.03) — la recherche rattachée à un compte, par l'empreinte ({@see AlertSubscriber::tokenHash()}) du jeton
     * de désinscription que portaient ses courriels d'avant le rattachement.
     *
     * @param  Builder<SavedSearch>  $query
     */
    public function scopeDuJetonDOrigine(Builder $query, string $empreinte): void
    {
        $query->where($query->qualifyColumn('unsubscribe_token_hash'), $empreinte);
    }

    /** Le destinataire de l'alerte : le compte, ou l'abonné sans compte. */
    public function recipient(): User|AlertSubscriber|null
    {
        return $this->user ?? $this->alertSubscriber;
    }
}
