<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\DuplicateSuspicion;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\ReviewStatus;
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\Review;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Tests\ApiTestCase;

/**
 * TCK-3050 — `GET /api/admin/moderation/dossiers` : un dossier par objet jugé (le bien et toutes ses
 * sources ouvertes, ou l'avis), des codes au lieu de textes, le plus ancien d'abord, le retard
 * compté sur la file entière.
 */
class ModerationDossierTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $agency;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agency = Agency::factory()->create();
        $moderator = User::factory()->withTwoFactor()->create();
        $this->materializeRoleProfile($moderator, 'super_admin');
        $this->actingAsApi($moderator);
    }

    private function dossiers(string $query = ''): TestResponse
    {
        return $this->getJson('/api/admin/moderation/dossiers'.($query !== '' ? "?{$query}" : ''))->assertOk();
    }

    private function pending(int $daysAgo): Property
    {
        return Property::factory()->create([
            'agency_id' => $this->agency->id,
            'status' => PropertyStatus::PendingReview,
            'submitted_at' => now()->subDays($daysAgo),
        ]);
    }

    /** Une photo unie : le détecteur de doublons n'en tire aucun soupçon (image dégénérée). */
    private function addPhoto(Property $property): void
    {
        $image = imagecreatetruecolor(32, 32);
        imagefill($image, 0, 0, imagecolorallocate($image, 200, 120, 80));
        ob_start();
        imagepng($image);
        imagedestroy($image);
        $property->addMediaFromString((string) ob_get_clean())->usingFileName('photo.png')->toMediaCollection('photos');
    }

    private function suspicion(Property $copy, int $daysAgo = 1): DuplicateSuspicion
    {
        $original = Property::factory()->published()->create([
            'agency_id' => Agency::factory()->create()->id,
            'price' => 150000,
            'currency' => 'EUR',
        ]);
        $suspicion = DuplicateSuspicion::create([
            'property_id' => $copy->id, 'matched_property_id' => $original->id, 'signal' => 'photo', 'distance' => 2,
        ]);
        $suspicion->forceFill(['created_at' => now()->subDays($daysAgo)])->save();

        return $suspicion;
    }

    private function review(int $daysAgo, bool $newAccount, ReviewStatus $status = ReviewStatus::Pending): Review
    {
        $author = User::factory()->create(['created_at' => $newAccount ? now() : now()->subYear()]);
        $review = Review::factory()->create([
            'reviewable_type' => Agency::class,
            'reviewable_id' => $this->agency->id,
            'author_id' => $author->id,
            'status' => $status,
        ]);
        DB::table('reviews')->where('id', $review->id)->update([
            'created_at' => now()->subDays($daysAgo), 'updated_at' => now()->subDays($daysAgo),
        ]);

        return $review;
    }

    /** AC1 — quatre soupçons sur un bien : UN dossier, quatre doublons, chacun avec son original. */
    public function test_a_property_with_four_suspicions_is_one_dossier_with_four_originals(): void
    {
        $copy = Property::factory()->published()->create(['agency_id' => $this->agency->id]);
        foreach (range(1, 7) as $i) {
            $this->addPhoto($copy);
        }
        foreach (range(1, 4) as $i) {
            $this->suspicion($copy, $i);
        }
        $this->addPhoto(DuplicateSuspicion::query()->firstOrFail()->matchedProperty);

        $response = $this->dossiers('filter[type]=property');

        $this->assertSame(1, $response->json('meta.total'));
        $this->assertSame(['property' => 1, 'review' => 0], $response->json('meta.counts'));
        $dossier = $response->json('data.0');
        $this->assertSame("subject:property:{$copy->id}", $dossier['key']);
        $this->assertSame(['pending_review' => 0, 'reports' => 0, 'duplicates' => 4], $dossier['counts']);
        $this->assertCount(4, $dossier['sources']);
        $this->assertCount(4, $dossier['duplicates']);
        foreach ($dossier['duplicates'] as $duplicate) {
            $this->assertSame('photo', $duplicate['signal']);
            $this->assertNotNull($duplicate['matched']['title']);
            $this->assertSame(150000.0, (float) $duplicate['matched']['price']);
            // P328.07 (TCK-3856) — un prix ne part jamais sans sa devise.
            $this->assertSame('EUR', $duplicate['matched']['currency']);
            $this->assertIsArray($duplicate['matched']['photos']);
            $this->assertNotNull($duplicate['matched_agency']['name']);
        }
        $this->assertSame($copy->title, $dossier['property']['title']);
        $this->assertSame('XOF', $dossier['property']['currency']);
        $this->assertSame($copy->reference_number, $dossier['property']['reference']);
        // Les photos se VOIENT : six au plus, chacune avec sa vignette (filigranée, jamais l'original).
        $this->assertCount(6, $dossier['property']['photos']);
        foreach ($dossier['property']['photos'] as $photo) {
            $this->assertIsString($photo['url']);
            $this->assertIsString($photo['thumb_url']);
        }
        $withPhoto = collect($dossier['duplicates'])->firstWhere('queue_id', 'suspected_duplicate:'.DuplicateSuspicion::query()->min('id'));
        $this->assertCount(1, $withPhoto['matched']['photos']);
        $this->assertTrue($withPhoto['matched']['is_public']);
        $this->assertNotNull($withPhoto['matched']['public_slug']);
        foreach ($dossier['sources'] as $source) {
            $this->assertNull($source['reporter'], 'un soupçon est une détection automatique');
        }
    }

    /** AC5 — des codes, jamais les deux textes que l'API écrivait. */
    public function test_reasons_are_codes_never_french_text(): void
    {
        $pending = $this->pending(2);
        PropertyReport::create(['property_id' => $pending->id, 'reason' => 'fraud', 'details' => 'Texte du signalant.']);
        $copy = Property::factory()->published()->create(['agency_id' => $this->agency->id]);
        $this->suspicion($copy);
        $this->review(1, false);

        $response = $this->dossiers();
        $raw = $response->getContent();
        $this->assertStringNotContainsString('Bien en attente de validation', $raw);
        $this->assertStringNotContainsString('Avis en attente de validation', $raw);

        $codes = collect($response->json('data'))->flatMap(fn (array $d) => $d['sources'])->pluck('reason_code', 'source_type')->all();
        $this->assertSame('pending_review', $codes['property']);
        $this->assertSame('fraud', $codes['property_report']);
        $this->assertSame('photo', $codes['suspected_duplicate']);
        $this->assertSame('pending', $codes['review']);

        $report = collect($response->json('data'))->flatMap(fn (array $d) => $d['sources'])->firstWhere('source_type', 'property_report');
        $this->assertSame('Texte du signalant.', $report['details']);

        // Le même examen sur l'ancienne route : la forme est gardée, les deux textes ont disparu.
        $index = $this->getJson('/api/admin/moderation')->assertOk()->getContent();
        $this->assertStringNotContainsString('en attente de validation', $index);

        $source = file_get_contents(app_path('Services/Admin/UnifiedModerationService.php'));
        $this->assertStringNotContainsString('Bien en attente de validation', $source);
        $this->assertStringNotContainsString('Avis en attente de validation', $source);
    }

    /** AC6 — le plus ancien d'abord ; « Signalés d'abord » met un signalement de 1 j avant 20 j. */
    public function test_oldest_first_by_default_and_flagged_first_on_demand(): void
    {
        $nine = $this->pending(9);
        $two = $this->pending(2);
        $twenty = $this->pending(20);

        $order = collect($this->dossiers()->json('data'))->pluck('property.id')->all();
        $this->assertSame([$twenty->id, $nine->id, $two->id], $order);

        $recent = collect($this->dossiers('sort=-oldest')->json('data'))->pluck('property.id')->all();
        $this->assertSame([$two->id, $nine->id, $twenty->id], $recent);

        $flagged = Property::factory()->published()->create(['agency_id' => $this->agency->id]);
        $report = PropertyReport::create(['property_id' => $flagged->id, 'reason' => 'fraud']);
        $report->forceFill(['created_at' => now()->subDay()])->save();

        $first = $this->dossiers('sort=flagged')->json('data.0');
        $this->assertSame($flagged->id, $first['property']['id']);
        $this->assertSame(1, $first['counts']['reports']);
        $this->assertSame($twenty->id, $this->dossiers()->json('data.0.property.id'));
    }

    /** AC7 — le retard se compte sur TOUTE la file filtrée, pas sur la page. */
    public function test_overdue_counts_the_whole_filtered_queue_not_the_page(): void
    {
        foreach (range(1, 25) as $i) {
            $this->pending(8 + $i);
        }
        $this->pending(1);

        $first = $this->dossiers('per_page=20');
        $this->assertCount(20, $first->json('data'));
        $this->assertSame(25, $first->json('meta.overdue'));
        $this->assertSame(26, $first->json('meta.total'));
        $this->assertSame(25, $this->dossiers('per_page=20&page=2')->json('meta.overdue'));
        $this->assertGreaterThan(7 * 24 * 60, $first->json('data.0.age_minutes'));
    }

    /** AC10 — `filter[source]=duplicate` ne rend que des dossiers portant un soupçon. */
    public function test_source_filter_keeps_dossiers_carrying_that_source(): void
    {
        $this->pending(3);
        $copy = $this->pending(4);
        $this->suspicion($copy);
        $this->review(1, false);

        $response = $this->dossiers('filter[type]=property&filter[source]=duplicate');
        $this->assertSame([$copy->id], collect($response->json('data'))->pluck('property.id')->all());
        $this->assertSame(['pending_review' => 1, 'reports' => 0, 'duplicates' => 1], $response->json('data.0.counts'));
        // L'onglet a son compte, l'autre onglet garde le sien.
        $this->assertSame(['property' => 1, 'review' => 1], $response->json('meta.counts'));
    }

    /** AC10 — « Suspects d'abord » : un avis suspect d'un jour avant un avis de vingt. */
    public function test_suspicious_first_puts_a_recent_suspicious_review_before_an_old_one(): void
    {
        $old = $this->review(20, false);
        $suspicious = $this->review(1, true);

        $this->assertSame($old->id, $this->dossiers('filter[type]=review')->json('data.0.review.id'));
        $first = $this->dossiers('filter[type]=review&sort=suspicious')->json('data.0');
        $this->assertSame($suspicious->id, $first['review']['id']);
        $this->assertTrue($first['suspicious']['flag']);
        $this->assertContains('new_account', $first['suspicious']['signals']);
    }

    /** Le filtre « État » des avis : signalés seulement. */
    public function test_status_filter_of_the_review_tab(): void
    {
        $this->review(3, false);
        $reported = $this->review(2, false, ReviewStatus::Reported);

        $data = $this->dossiers('filter[type]=review&filter[status]=flagged')->json('data');
        $this->assertSame([$reported->id], collect($data)->pluck('review.id')->all());
        $this->assertSame('reported', $data[0]['sources'][0]['reason_code']);
    }

    /** AC10 — l'ancienne route garde exactement ses clés (la page en service la lit). */
    public function test_the_index_route_keeps_its_shape(): void
    {
        $this->pending(2);

        $keys = array_keys($this->getJson('/api/admin/moderation')->assertOk()->json('data.0'));
        sort($keys);
        $this->assertSame([
            'age_minutes', 'agency', 'claim', 'created_at', 'decisions', 'duplicate', 'id', 'reason', 'reported_at',
            'reported_count', 'reporter', 'source_type', 'status', 'subject', 'subject_id', 'subject_type', 'suspicious', 'type',
        ], $keys);
    }

    /** La dernière décision, pour l'état vide : qui, quand — un nom sans coordonnée. */
    public function test_last_decision_is_read_from_the_journal(): void
    {
        $this->assertNull($this->dossiers()->json('meta.last_decision'));

        $property = $this->pending(2);
        $this->postJson("/api/admin/moderation/property:{$property->id}/decide", ['decision' => 'approve'])->assertOk();

        $last = $this->dossiers()->json('meta.last_decision');
        $this->assertNotNull($last['at']);
        $this->assertArrayNotHasKey('email', $last['by']);
    }

    /** Une requête pour la page, pas une par dossier : 2 et 10 dossiers coûtent le même nombre de requêtes. */
    public function test_the_page_costs_the_same_number_of_queries_for_two_or_ten_dossiers(): void
    {
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->dossiers('filter[type]=property');
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };

        $make = function (int $i): void {
            $property = $this->pending($i);
            $this->addPhoto($property);
            $this->addPhoto($this->suspicion($property)->matchedProperty);
        };
        foreach (range(1, 2) as $i) {
            $make($i);
        }
        $two = $count();
        foreach (range(3, 10) as $i) {
            $make($i);
        }

        $this->assertSame($two, $count());
    }
}
