<?php

namespace Database\Factories;

use App\Models\Document;
use App\Models\Enums\DocumentType;
use App\Models\Property;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

class DocumentFactory extends Factory
{
    protected $model = Document::class;

    public function definition(): array
    {
        return [
            // Avant `documentable_id`, qui le lit.
            'uploaded_by' => User::factory(),
            // TCK-4035 (ADR-0157) — sans porteur précisé, un bien du téléverseur : celui d'un tiers, toujours dans une
            // agence, ne lui serait pas lisible.
            'documentable_id' => fn (array $a): int => Property::factory()->create(['user_id' => $a['uploaded_by'] ?? User::factory()])->id,
            'documentable_type' => Property::class,
            'name' => fake()->words(3, true),
            'type' => fake()->randomElement(DocumentType::cases())->value,
            'description' => fake()->optional()->sentence(),
            'is_verified' => false,
        ];
    }

    public function verified(): static
    {
        return $this->state(fn () => [
            'is_verified' => true,
            'verified_by' => User::factory(),
            'verified_at' => now(),
        ]);
    }
}
