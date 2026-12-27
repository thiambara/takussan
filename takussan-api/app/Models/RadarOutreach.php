<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Enums\RadarOutreachChannel;
use App\Models\Enums\RadarOutreachOutcome;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

/**
 * TCK-2388 (ADR-0077 §3, §4) — un message de démarchage à un annonceur : le texte EXACT du lien `wa.me`
 * (`message`, la concaténation des segments du composeur), la version des clauses employée, l'envoi, l'issue,
 * et la chaîne des relances (`follow_up_of_id`, une relance au plus par message). Il couvre une ou plusieurs
 * annonces (`radar_outreach_listing`).
 */
class RadarOutreach extends AbstractModel
{
    use HasFactory;

    protected $fillable = [
        'radar_advertiser_id', 'channel', 'locale', 'clauses_version', 'salutation', 'summary', 'message',
        'follow_up_of_id', 'follow_up_rank', 'created_by_id', 'sent_at', 'sent_by_id',
        'outcome', 'outcome_at', 'outcome_by_id',
    ];

    protected $casts = [
        'channel' => RadarOutreachChannel::class,
        'outcome' => RadarOutreachOutcome::class,
        'sent_at' => 'datetime',
        'outcome_at' => 'datetime',
        'follow_up_rank' => 'integer',
        'provider_error_code' => 'integer',
    ];

    // Aucune liste de messages : la fiche annonceur les rend par `RadarOutreachResource`. Seules les colonnes que cette
    // ressource expose sont lisibles par un sparse fieldset ; les auteurs (`*_by_id`) et l'annonceur n'en font pas partie.
    protected static array $queryFields = [
        'id', 'locale', 'clauses_version', 'salutation', 'summary', 'message', 'follow_up_of_id', 'follow_up_rank',
        'sent_at', 'outcome', 'outcome_at', 'created_at',
    ];

    public function advertiser(): BelongsTo
    {
        return $this->belongsTo(RadarAdvertiser::class, 'radar_advertiser_id');
    }

    public function listings(): BelongsToMany
    {
        return $this->belongsToMany(RadarListing::class, 'radar_outreach_listing');
    }

    public function consents(): HasMany
    {
        return $this->hasMany(RadarConsent::class, 'radar_outreach_id');
    }

    /** TCK-3191 — l'issue d'un message tranche les réponses déjà reçues ; appelée avec elle, sous le verrou du message. */
    public function settleReplies(User $by): void
    {
        $this->consents()->whereNull('settled_at')->update(['settled_at' => now(), 'settled_by_id' => $by->id]);
    }

    /** Le message dont celui-ci est la relance. */
    public function followUpOf(): BelongsTo
    {
        return $this->belongsTo(self::class, 'follow_up_of_id');
    }

    /** La relance de ce message, s'il y en a une : la chaîne est une liste, jamais un arbre. */
    public function followUp(): HasOne
    {
        return $this->hasOne(self::class, 'follow_up_of_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by_id');
    }

    public function sender(): BelongsTo
    {
        return $this->belongsTo(User::class, 'sent_by_id');
    }

    /** L'opérateur qui a tranché l'issue. */
    public function outcomeBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'outcome_by_id');
    }

    public function isSent(): bool
    {
        return $this->sent_at !== null;
    }

    /** La dernière réponse déposée sur ce message, la plus récente d'abord par date puis par identifiant. */
    public function latestReply(): ?RadarConsent
    {
        return $this->consents()->orderByDesc('created_at')->orderByDesc('id')->first();
    }
}
