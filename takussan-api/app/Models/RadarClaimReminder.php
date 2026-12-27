<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Enums\RadarOutreachChannel;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * TCK-3063 (ADR-0143) — une relance de réclamation envoyée : le texte fixe `reclamation.v1` qui renvoie à l'annonceur le
 * lien de son message d'accord (`radar_outreach_id`), avec son échéance. Le lien n'est pas renouvelé ; au plus
 * `radar.claim.reminder_max` relances par message d'accord, à `radar.claim.reminder_after_days` jours d'écart. N'existe
 * qu'envoyée : il n'y a pas de brouillon, le texte se recompose à l'identique depuis le message d'accord.
 */
class RadarClaimReminder extends AbstractModel
{
    protected $fillable = [
        'radar_advertiser_id', 'radar_outreach_id', 'version', 'locale', 'message', 'channel',
        'provider_message_id', 'provider_status', 'sent_at', 'sent_by_id',
    ];

    protected $casts = [
        'channel' => RadarOutreachChannel::class,
        'provider_error_code' => 'integer',
        'sent_at' => 'datetime',
    ];

    // Aucune liste propre : la fiche annonceur les rend dans son historique. Ni l'auteur ni l'identifiant de Meta.
    protected static array $queryFields = ['id', 'version', 'locale', 'message', 'channel', 'sent_at', 'created_at'];

    public function advertiser(): BelongsTo
    {
        return $this->belongsTo(RadarAdvertiser::class, 'radar_advertiser_id');
    }

    /** Le message d'accord dont le lien est renvoyé. */
    public function outreach(): BelongsTo
    {
        return $this->belongsTo(RadarOutreach::class, 'radar_outreach_id');
    }

    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sent_by_id');
    }
}
