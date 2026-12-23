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
 * Une case sous le seuil (10 annonces, 3 annonceurs) est écrite mais `is_published = false` — et elle ne
 * sort JAMAIS de l'API publique : toute lecture publique passe par {@see self::scopeServie()} (ce que
 * montrent les pages) ou {@see self::scopeConservee()} (ce que gardent le CSV et l'historique).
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
     * Ce que montrent les PAGES (l'indice, le bloc d'un lieu, le brouillon de son texte) : une case
     * publiée (`is_published`), d'une ville, ou d'un quartier qui a une page (approuvé, non fusionné —
     * {@see SlugPublicDeLieu::etatDuQuartier()}).
     * Un quartier en attente, refusé ou fusionné n'y sort pas.
     *
     * @param  Builder<MarketIndexSnapshot>  $query
     * @return Builder<MarketIndexSnapshot>
     */
    public function scopeServie(Builder $query): Builder
    {
        return $this->publieeDUnLieu($query, avecFusionnes: false);
    }

    /**
     * TCK-3216 (ADR-0141, amendement du 2026-12-23) — ce que gardent le CSV et l'historique : les cases
     * servies, plus celles d'un quartier APPROUVÉ puis fusionné. Un chiffre publié sous CC BY 4.0 reste
     * dans sa source, sous l'ancien nom. Une fusion ne change pas le statut de sa source : un quartier
     * fusionné alors qu'il était en attente n'a jamais été public, et n'y entre pas.
     *
     * @param  Builder<MarketIndexSnapshot>  $query
     * @return Builder<MarketIndexSnapshot>
     */
    public function scopeConservee(Builder $query): Builder
    {
        return $this->publieeDUnLieu($query, avecFusionnes: true);
    }

    /**
     * @param  Builder<MarketIndexSnapshot>  $query
     * @return Builder<MarketIndexSnapshot>
     */
    private function publieeDUnLieu(Builder $query, bool $avecFusionnes): Builder
    {
        return $query
            ->where($query->qualifyColumn('is_published'), true)
            ->where(fn (Builder $q) => $q
                ->where($q->qualifyColumn('place_type'), PlaceText::TYPE_CITY)
                ->orWhere(fn (Builder $quartier) => $quartier
                    ->where($quartier->qualifyColumn('place_type'), PlaceText::TYPE_NEIGHBORHOOD)
                    ->whereIn($quartier->qualifyColumn('place_id'), GeoNeighborhood::query()
                        ->where('status', ReferentialStatus::Approved)
                        ->when(! $avecFusionnes, fn (Builder $q) => $q->whereNull('merged_into_id'))
                        ->select('id'))));
    }
}
