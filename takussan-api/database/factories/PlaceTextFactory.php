<?php

namespace Database\Factories;

use App\Models\GeoCity;
use App\Models\GeoNeighborhood;
use App\Models\PlaceText;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * TCK-3026 — un BROUILLON par défaut (ni relecteur, ni publication) : un texte publié se demande
 * explicitement par {@see self::published()}, qui pose le relecteur avec.
 *
 * @extends Factory<PlaceText>
 */
class PlaceTextFactory extends Factory
{
    protected $model = PlaceText::class;

    public function definition(): array
    {
        return [
            'place_type' => PlaceText::TYPE_NEIGHBORHOOD,
            'place_id' => GeoNeighborhood::factory(),
            'locale' => 'fr',
            'intro' => fake()->sentence(12),
            'body' => "## Vivre ici\n\n".fake()->paragraph(),
            'author_name' => 'Rédaction Takussan',
        ];
    }

    public function forPlace(GeoCity|GeoNeighborhood $lieu): static
    {
        return $this->state(fn () => [
            'place_type' => PlaceText::typeDe($lieu),
            'place_id' => $lieu->getKey(),
        ]);
    }

    public function published(?User $relecteur = null): static
    {
        return $this->state(fn () => [
            'reviewed_by_id' => $relecteur?->getKey() ?? User::factory(),
            'reviewed_at' => now(),
            'published_at' => now(),
        ]);
    }
}
