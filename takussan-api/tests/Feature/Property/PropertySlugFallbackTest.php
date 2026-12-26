<?php

namespace Tests\Feature\Property;

use App\Models\Agency;
use App\Models\Property;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;

/**
 * TCK-618 (contrainte 1) — un titre sans lettre latine garde un slug lisible.
 *
 * `Str::slug()` rend `''` pour un titre fait d'émojis, d'idéogrammes ou de tirets : le slug devenait
 * `-XXXXXX`. Le repli `bien-XXXXXX` ne vaut qu'à la CRÉATION — aucun slug existant ne change, faute
 * de mécanisme de redirection d'un ancien slug.
 */
class PropertySlugFallbackTest extends ApiTestCase
{
    use RefreshDatabase;

    /** @return array<string, array{string}> */
    public static function titresSansLettreLatine(): array
    {
        return [
            'émojis' => ['🏠🌴'],
            'idéogrammes' => ['北京公寓'],
            'tirets' => ['---'],
        ];
    }

    #[DataProvider('titresSansLettreLatine')]
    public function test_le_slug_commence_par_une_lettre(string $titre): void
    {
        $property = Property::factory()->create(['title' => $titre, 'slug' => null]);

        $this->assertMatchesRegularExpression('/^[a-z][a-z0-9-]*-[A-Za-z0-9]{6}$/', (string) $property->slug);
    }

    public function test_un_titre_latin_garde_son_slug(): void
    {
        $property = Property::factory()->create(['title' => 'Villa Mermoz', 'slug' => null]);

        $this->assertMatchesRegularExpression('/^villa-mermoz-[A-Za-z0-9]{6}$/', (string) $property->slug);
    }

    public function test_un_slug_existant_sans_prefixe_ne_change_pas_a_la_modification(): void
    {
        $property = Property::factory()->create(['title' => '🏠🌴', 'slug' => '-AbC123']);

        $property->update(['description' => 'Une autre description']);

        $this->assertSame('-AbC123', $property->refresh()->slug);
    }

    /**
     * P343.07 (TCK-3973) — un titre au plus long de sa colonne (255) crée le bien : le slug, titre et suffixe de 7,
     * dépassait la sienne et rendait 500 dès 249 caractères.
     */
    #[DataProvider('titresLongs')]
    public function test_un_titre_a_la_borne_cree_le_bien(string $titre, string $base): void
    {
        $agence = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agence]);

        $id = $this->postJson('/api/properties', [
            'title' => $titre,
            'type' => 'apartment',
            'contract_type' => 'rent',
            'rent_period' => 'monthly',
            'price' => 150_000,
        ])->assertCreated()->json('data.id');

        $bien = Property::query()->findOrFail($id);
        $this->assertSame($titre, $bien->title);
        $this->assertMatchesRegularExpression('/^'.$base.'-[A-Za-z0-9]{6}$/', (string) $bien->slug);
    }

    /** @return array<string, array{string, string}> */
    public static function titresLongs(): array
    {
        return [
            '248 caractères : le slug est entier' => [str_repeat('a', 248), 'a{248}'],
            '255 caractères : le slug est coupé' => [str_repeat('a', 255), 'a{248}'],
            'le slug plus long que le titre' => [str_repeat('œ', 200), '(oe){124}'],
            'coupé sur un tiret : pas deux tirets de suite' => [str_repeat('a', 247).' bbb', 'a{247}'],
        ];
    }
}
