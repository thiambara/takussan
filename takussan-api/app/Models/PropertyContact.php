<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Enums\FormerAccountPhone;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * TCK-633 (lot C) — un numéro à appeler SUR PLACE (gardien, voisin), titré, non vérifié. Jamais
 * dans `PropertyResource` : il ne sort au public que par `GET /public/properties/{slug}/contact`.
 */
class PropertyContact extends AbstractModel
{
    protected $fillable = ['property_id', 'label', 'phone', 'has_whatsapp', 'position', 'former_account_phone'];

    protected $casts = [
        'has_whatsapp' => 'boolean',
        'position' => 'integer',
        'former_account_phone' => FormerAccountPhone::class,
    ];

    /** TCK-3328 — servi aux visiteurs, sauf s'il porte le numéro que l'annonceur du radar a quitté. */
    public function isServed(): bool
    {
        return $this->former_account_phone !== FormerAccountPhone::Suspended;
    }

    /** La forme SQL de {@see self::isServed()}. */
    public function scopeServed(Builder $query): void
    {
        $query->where(fn (Builder $q) => $q->whereNull('former_account_phone')
            ->orWhere('former_account_phone', '!=', FormerAccountPhone::Suspended->value));
    }

    /** Les contacts d'un bien né du radar (`metadata.radar_listing_id`), ou de tous les autres. */
    public function scopeFromRadar(Builder $query, bool $fromRadar = true): void
    {
        $query->whereHas('property', fn (Builder $q) => $fromRadar
            ? $q->whereNotNull('metadata->radar_listing_id')
            : $q->whereNull('metadata->radar_listing_id'));
    }

    public function property(): BelongsTo
    {
        return $this->belongsTo(Property::class);
    }
}
