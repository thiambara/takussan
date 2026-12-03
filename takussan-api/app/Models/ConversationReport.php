<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * TCK-2859 (ADR-0114 § 2) — le signalement d'une conversation par un de ses participants : un motif
 * codé (`reason`), un commentaire libre facultatif (`comment`, ≤ 500). Un seul par auteur et par fil.
 *
 * Il ne gèle rien : le fil reste ouvert, personne n'est prévenu. Il se lit par le seul super-admin
 * (`GET /api/admin/conversation-reports`), sans le contenu des messages.
 *
 * TCK-3051 (ADR-0114 § 2, amendement du 2026-12-03) — un état et une issue déclarée : `handled_at`,
 * `handled_by_id`, `outcome` ({@see self::OUTCOMES}), `outcome_note`. La décision se prend par FIL
 * (tous ses signalements ouverts) et n'exécute rien.
 */
class ConversationReport extends AbstractModel
{
    use HasFactory;

    /** TCK-3051 — les issues déclarées ; le front porte les libellés. */
    public const OUTCOME_DISMISSED = 'dismissed';

    public const OUTCOMES = [self::OUTCOME_DISMISSED, 'account_blocked', 'property_withdrawn', 'agency_notified'];

    protected $fillable = ['conversation_id', 'reporter_id', 'reason', 'comment'];

    protected $casts = [
        // TCK-3051
        'handled_at' => 'datetime',
        'handled_by_id' => 'integer',
    ];

    protected static array $queryFields = ['id', 'conversation_id', 'reporter_id', 'reason', 'comment', 'created_at'];

    public function conversation(): BelongsTo
    {
        return $this->belongsTo(Conversation::class)->withTrashed();
    }

    public function reporter(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reporter_id');
    }

    /** TCK-3051 — l'opérateur qui a traité le fil. */
    public function handledBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'handled_by_id');
    }

    /** TCK-3051 — les signalements à traiter. */
    public function scopeOpen(Builder $query): Builder
    {
        return $query->whereNull($query->qualifyColumn('handled_at'));
    }
}
