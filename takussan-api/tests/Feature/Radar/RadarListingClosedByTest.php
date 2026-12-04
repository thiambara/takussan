<?php

namespace Tests\Feature\Radar;

use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\RadarDiscardReason;
use App\Models\Enums\RadarListingStage;
use App\Models\RadarListing;
use App\Services\Radar\RadarListingReview;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-3066 (audit 12, chantier D, AC6b) — `GET listings/{id}` rend `closed` : qui a clos la fiche, et quand, lu du
 * dernier événement de clôture au journal. Sans événement, ni auteur ni instant inventés ; hors d'une étape qui ferme
 * la fiche, `null` — même quand un vieil événement de doublon traîne au journal.
 */
class RadarListingClosedByTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
    }

    private function fiche(RadarListing $listing): array
    {
        return $this->getJson("/api/admin/radar/listings/{$listing->id}")->assertOk()->json('data');
    }

    public function test_a_duplicate_names_the_operator_who_marked_it_and_when(): void
    {
        $pape = $this->operateur(PlatformProfileLevel::Support, ['first_name' => 'Pape', 'last_name' => 'Ndiaye']);
        $origine = RadarListing::factory()->extracted()->create();
        $listing = RadarListing::factory()->extracted()->create();
        app(RadarListingReview::class)->markDuplicate($listing, $origine->id, null, $pape);

        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $closed = $this->fiche($listing)['closed'];

        $this->assertSame('radar_listing_marked_duplicate', $closed['event']);
        $this->assertSame(['id' => $pape->id, 'name' => 'Pape Ndiaye'], $closed['by']);
        $this->assertMatchesRegularExpression('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/', $closed['at']);
    }

    public function test_a_discarded_listing_names_its_operator_too(): void
    {
        $awa = $this->operateur(PlatformProfileLevel::SuperAdmin, ['first_name' => 'Awa', 'last_name' => 'Sow']);
        $listing = RadarListing::factory()->extracted()->create();
        app(RadarListingReview::class)->discard($listing, RadarDiscardReason::cases()[0], $awa);

        $this->agirEnOperateur(PlatformProfileLevel::Support);
        $closed = $this->fiche($listing)['closed'];

        $this->assertSame('radar_listing_discarded', $closed['event']);
        $this->assertSame('Awa Sow', $closed['by']['name']);
    }

    public function test_without_any_event_the_closure_has_no_author_and_no_date(): void
    {
        $origine = RadarListing::factory()->extracted()->create();
        $listing = RadarListing::factory()->extracted()->create(['stage' => RadarListingStage::Duplicate, 'duplicate_of_listing_id' => $origine->id]);

        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $this->assertSame(['event' => null, 'by' => null, 'at' => null], $this->fiche($listing)['closed']);
    }

    public function test_an_open_listing_is_not_closed_even_with_an_old_duplicate_event(): void
    {
        $pape = $this->operateur(PlatformProfileLevel::Support);
        $origine = RadarListing::factory()->extracted()->create();
        $listing = RadarListing::factory()->extracted()->create();
        app(RadarListingReview::class)->markDuplicate($listing, $origine->id, null, $pape);
        // Séparée depuis (une fusion défaite, ou une remise à la main) : la fiche se relit.
        $listing->refresh()->forceFill(['stage' => RadarListingStage::Extracted, 'duplicate_of_listing_id' => null])->save();

        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $this->assertNull($this->fiche($listing)['closed']);
    }

    public function test_the_list_does_not_pay_for_it(): void
    {
        RadarListing::factory()->extracted()->create();
        $this->agirEnOperateur(PlatformProfileLevel::Support);

        $this->assertArrayNotHasKey('closed', $this->getJson('/api/admin/radar/listings')->assertOk()->json('data.0'));
    }
}
