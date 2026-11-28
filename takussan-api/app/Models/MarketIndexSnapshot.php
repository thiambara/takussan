<?php

namespace App\Models;

use App\Models\Bases\AbstractModel;
use App\Models\Enums\ReferentialStatus;
use App\Services\Market\IndiceDesPrix;
use App\Services\Places\SlugPublicDeLieu;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;

/**
 * TCK-3031 (ADR-0141 § 3) — une case de l'indice Takussan des prix demandés, figée pour un mois.
 *
 * **Ajout seul** : écrite par {@see IndiceDesPrix::figer()}, jamais réécrite.
 * Une case sous le seuil est écrite (`sample_size` le dit) mais `is_published = false` — et elle ne
 * sort JAMAIS de l'API publique : toute lecture publique passe par {@see self::scopeServie()}.
 *
 * `place_type` porte les alias de `PlaceText` (`geo_city`, `geo_neighborhood`), pas une morph map.
 */
class MarketIndexSnapshot extends AbstractModel
{
    use HasFactory;

    public const METRIC_MONTHLY_RENT = 'monthly_rent';

    public const METRIC_PRICE_PER_SQM = 'price_per_sqm';

    protected $fillable = [
        'period', 'method_version', 'place_type', 'place_id', 'contract', 'type_group', 'bedrooms',
        'metric', 'median', 'q1', 'q3', 'sample_size', 'is_published', 'computed_at',
    ];

    protected $casts = [
        'period' => 'date',
        'method_version' => 'integer',
        'place_id' => 'integer',
        'bedrooms' => 'integer',
        'median' => 'decimal:2',
        'q1' => 'decimal:2',
        'q3' => 'decimal:2',
        'sample_size' => 'integer',
        'is_published' => 'boolean',
        'computed_at' => 'datetime',
    ];

    /**
     * LE prédicat « servie au public », le seul que lisent le JSON, l'historique et le CSV :
     * une case publiée (`sample_size >= 10`), d'une ville, ou d'un quartier qui a une page
     * (approuvé, non fusionné — {@see SlugPublicDeLieu::etatDuQuartier()}).
     * Un quartier en attente, refusé ou fusionné ne fait pas sortir son nom par l'indice.
     *
     * @param  Builder<MarketIndexSnapshot>  $query
     * @return Builder<MarketIndexSnapshot>
     */
    public function scopeServie(Builder $query): Builder
    {
        return $query
            ->where($query->qualifyColumn('is_published'), true)
            ->where(fn (Builder $q) => $q
                ->where($q->qualifyColumn('place_type'), PlaceText::TYPE_CITY)
                ->orWhere(fn (Builder $quartier) => $quartier
                    ->where($quartier->qualifyColumn('place_type'), PlaceText::TYPE_NEIGHBORHOOD)
                    ->whereIn($quartier->qualifyColumn('place_id'), GeoNeighborhood::query()
                        ->where('status', ReferentialStatus::Approved)
                        ->whereNull('merged_into_id')
                        ->select('id'))));
    }
}
