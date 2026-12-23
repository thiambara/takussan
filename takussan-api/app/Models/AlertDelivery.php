<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * TCK-3034 (ADR-0142 § 7) — un ENVOI d'un déclenchement : (déclenchement, règle, canal, destinataire). Livré seul
 * par `SendAdminAlert` : une ligne `sent` ne repart jamais à la tentative suivante.
 *
 * `recipient_label` est l'adresse d'un e-mail, l'HÔTE seul d'un webhook — jamais son URL, qui porte le secret du
 * canal. `recipient_hash` (HMAC) retrouve le destinataire dans la règle au moment de livrer.
 */
class AlertDelivery extends AbstractModel
{
    use HasFactory;

    public const STATUS_PENDING = 'pending';

    public const STATUS_SENT = 'sent';

    public const STATUS_FAILED = 'failed';

    protected $fillable = [
        'alert_trigger_id',
        'alert_rule_id',
        'channel',
        'recipient_label',
        'recipient_hash',
        'status',
        'attempts',
        'error_code',
        'sent_at',
    ];

    protected $casts = [
        'attempts' => 'integer',
        'sent_at' => 'datetime',
    ];

    public function trigger(): BelongsTo
    {
        return $this->belongsTo(AlertTrigger::class, 'alert_trigger_id');
    }

    public function rule(): BelongsTo
    {
        return $this->belongsTo(AlertRule::class, 'alert_rule_id');
    }
}
