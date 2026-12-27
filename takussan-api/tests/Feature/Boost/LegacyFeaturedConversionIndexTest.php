<?php

namespace Tests\Feature\Boost;

use App\Models\Property;
use App\Services\Admin\PlatformSettingService;
use App\Services\Boost\LegacyFeaturedConversion;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\Concerns\InteractsWithMeilisearch;
use Tests\TestCase;

/**
 * TCK-2208 (P122.04, décision du porteur) — `LegacyFeaturedConversion` réécrit `featured` et
 * `sponsored_until` par `DB::table()`, que l'observateur de Scout ne voit pas. La conversion réindexe
 * les biens qu'elle touche (`takussan-api/CLAUDE.md` § Recherche, TCK-1990). Le cas d'origine, un bien
 * sans agence, n'existe plus (ADR-0157, TCK-4035) : la vedette posée en base à l'insu de l'index le joue.
 */
class LegacyFeaturedConversionIndexTest extends TestCase
{
    use InteractsWithMeilisearch;
    use RefreshDatabase;

    /** @return list<int> */
    private function sponsorises(): array
    {
        // TCK-2500 — une page d'une carte, qui ne porte pas la vedette (plus ancienne) : une vedette déjà parmi les cartes de
        // la page n'est plus servie en emplacement.
        return array_column($this->getJson('/api/public/properties/search?per_page=1')->assertOk()->json('sponsored'), 'id');
    }

    public function test_la_vedette_convertie_rejoint_l_index(): void
    {
        $vedette = Property::factory()->published()->create(['published_at' => now()->subDay()]);
        Property::factory()->count(2)->published()->create();
        $this->indexProperties();
        app(PlatformSettingService::class)->bulkUpdate([
            'boost.sponsored_slots_per_page' => 5,
            'boost.reserved_top_results' => 0,
        ], $this->actingAsRole('super_admin'));
        DB::table('properties')->where('id', $vedette->id)->update(['featured' => true]);

        // Témoin de harnais : l'index ignore l'écriture directe.
        $this->assertNotContains($vedette->id, $this->sponsorises());

        $this->assertSame(1, app(LegacyFeaturedConversion::class)->run());
        $this->waitForMeilisearch();

        $this->assertTrue($vedette->fresh()->sponsored_until->isFuture());
        $this->assertContains($vedette->id, $this->sponsorises(), 'l\'index suit la base');
    }
}
