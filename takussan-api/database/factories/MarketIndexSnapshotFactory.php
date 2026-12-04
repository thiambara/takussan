<?php

namespace Database\Factories;

use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\MarketIndexSnapshot;
use App\Models\PlaceText;
use App\Services\Market\IndiceDesPrix;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * TCK-3031 — une case NON publiée par défaut (sous le seuil) : une case publiée se demande par
 * {@see self::published()}, qui pose une taille d'échantillon au seuil.
 *
 * @extends Factory<MarketIndexSnapshot>
 */
class MarketIndexSnapshotFactory extends Factory
{
    protected $model = MarketIndexSnapshot::class;

    public function definition(): array
    {
        return [
            'period' => now()->subMonthNoOverflow()->startOfMonth()->toDateString(),
            'method_version' => IndiceDesPrix::METHOD_VERSION,
            'place_type' => PlaceText::TYPE_NEIGHBORHOOD,
            'place_id' => GeoNeighborhood::factory(),
            'contract' => 'rent',
            'type_group' => 'apartment',
            'bedrooms' => null,
            'metric' => MarketIndexSnapshot::METRIC_MONTHLY_RENT,
            'median' => 250000,
            'q1' => 220000,
            'q3' => 280000,
            'sample_size' => IndiceDesPrix::SEUIL - 1,
            'is_published' => false,
            'computed_at' => now(),
        ];
    }

    public function published(): static
    {
        return $this->state(['sample_size' => IndiceDesPrix::SEUIL, 'is_published' => true]);
    }

    public function forPlace(GeoCity|GeoNeighborhood $lieu): static
    {
        return $this->state(fn () => ['place_type' => PlaceText::typeDe($lieu), 'place_id' => $lieu->getKey()]);
    }
}
