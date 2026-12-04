<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\DuplicateSuspicion;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\PropertyStatus;
use App\Models\Property;
use App\Models\PropertyReport;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;
use Tests\Support\OperateursPlateforme;

/**
 * TCK-3053 — le catalogue des biens de la console (`GET /api/admin/properties`, `GET …/{id}`) : `super_admin` seul
 * (AC1, jamais « 200, total 0 » à un `viewer`), le filtre et la colonne « Confiance » (AC2) lus dans la requête de la
 * page, la fiche (verrou, historique, dossier de modération).
 */
class AdminPropertyCatalogTest extends ApiTestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    /** Les champs épars exacts du front (`CATALOGUE_FIELDS`, `lib/queries/catalogue-des-biens.ts`). */
    private const FIELDS = 'id,agency_id,reference_number,title,type,contract_type,rent_period,status,price,currency,published_at,updated_at';

    private function liste(string $query = ''): array
    {
        return $this->getJson('/api/admin/properties?fields[properties]='.self::FIELDS.'&include=address,agency&per_page=20'.$query)
            ->assertOk()->json();
    }

    private function report(Property $property, bool $open = true): PropertyReport
    {
        return PropertyReport::create([
            'property_id' => $property->id,
            'reporter_fingerprint' => str_repeat((string) random_int(0, 9), 64),
            'reason' => 'fraud',
            'resolved_at' => $open ? null : now(),
        ]);
    }

    private function suspicion(Property $property): DuplicateSuspicion
    {
        return DuplicateSuspicion::create([
            'property_id' => $property->id,
            'matched_property_id' => Property::factory()->create()->id,
            'signal' => DuplicateSuspicion::SIGNAL_PHOTO,
            'distance' => 2,
        ]);
    }

    public function test_viewer_and_support_are_refused_never_an_empty_catalogue(): void
    {
        $property = Property::factory()->published()->create();

        foreach ([PlatformProfileLevel::Viewer, PlatformProfileLevel::Support] as $level) {
            $this->agirEnOperateur($level);
            $this->getJson('/api/admin/properties')->assertForbidden();
            $this->getJson("/api/admin/properties/{$property->id}")->assertForbidden();
        }
    }

    public function test_the_catalogue_reads_every_agency_with_the_front_fields(): void
    {
        Property::factory()->published()->create(['agency_id' => Agency::factory()->create()->id]);
        Property::factory()->create(['agency_id' => Agency::factory()->create()->id, 'status' => PropertyStatus::Draft]);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $page = $this->liste();

        $this->assertSame(2, $page['meta']['total']);
        $row = $page['data'][0];
        $this->assertArrayHasKey('updated_at', $row);
        $this->assertNotNull($row['agency']['name']);
        $this->assertSame(['platform_hold_at' => null, 'open_reports' => 0, 'open_duplicates' => 0, 'pending_review' => false], $row['trust']);
    }

    public function test_trust_counts_and_trust_filter(): void
    {
        $held = Property::factory()->create(['platform_hold_at' => now(), 'status' => PropertyStatus::Rejected]);
        $reported = Property::factory()->published()->create();
        $this->report($reported);
        $this->report($reported);
        $this->report($reported, open: false);
        $duplicate = Property::factory()->published()->create();
        $this->suspicion($duplicate);
        $pending = Property::factory()->create(['status' => PropertyStatus::PendingReview]);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $ids = fn (array $page) => collect($page['data'])->pluck('id')->sort()->values()->all();

        $this->assertSame([$held->id], $ids($this->liste('&filter[trust]=hold')));
        $this->assertSame([$reported->id], $ids($this->liste('&filter[trust]=reported')));
        $this->assertContains($duplicate->id, $ids($this->liste('&filter[trust]=duplicate')));
        $this->assertSame([$pending->id], $ids($this->liste('&filter[trust]=pending_review')));

        $row = collect($this->liste()['data'])->firstWhere('id', $reported->id);
        $this->assertSame(2, $row['trust']['open_reports']);
        $heldRow = collect($this->liste('&filter[trust]=hold')['data'])->first();
        $this->assertNotNull($heldRow['trust']['platform_hold_at']);

        $this->getJson('/api/admin/properties?filter[trust]=nope')->assertUnprocessable();
    }

    /** `trust` n'est pas un filtre de la route d'agence : une agence ne trie pas ses biens par signalement reçu. */
    public function test_trust_is_not_a_filter_of_the_agency_route(): void
    {
        $agency = Agency::factory()->create();
        $admin = User::factory()->withTwoFactor()->create();
        $this->materializeRoleProfile($admin, 'agency_admin', $agency);
        $this->actingAsApi($admin);

        $this->getJson('/api/properties?filter[trust]=reported')->assertStatus(400);
    }

    public function test_the_page_reads_a_bounded_number_of_queries(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->liste();
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        };

        Property::factory()->count(2)->published()->create()->each(fn (Property $p) => $this->report($p));
        $two = $count();
        Property::factory()->count(18)->published()->create()->each(function (Property $p) {
            $this->report($p);
            $this->suspicion($p);
        });
        $twenty = $count();

        $this->assertSame($two, $twenty, 'une requête de plus par bien');
    }

    public function test_search_status_public_and_sort_by_updated_at(): void
    {
        $old = Property::factory()->published()->create(['title' => 'Villa ancienne', 'updated_at' => now()->subDays(3)]);
        $new = Property::factory()->published()->create(['title' => 'Studio récent', 'updated_at' => now()]);
        Property::factory()->create(['title' => 'Villa brouillon', 'status' => PropertyStatus::Draft]);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $this->assertSame([$new->id, $old->id], collect($this->liste('&filter[public]=1')['data'])->pluck('id')->all());
        $this->assertSame([$old->id, $new->id], collect($this->liste('&filter[public]=1&sort=updated_at')['data'])->pluck('id')->all());
        $this->assertSame(2, $this->liste('&filter[search]=villa')['meta']['total']);
    }

    public function test_the_sheet_of_a_reported_listing(): void
    {
        $property = Property::factory()->published()->create();
        $this->report($property);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $sheet = $this->getJson("/api/admin/properties/{$property->id}")->assertOk()->json('data');

        $this->assertSame(1, $sheet['trust']['open_reports']);
        $this->assertSame("subject:property:{$property->id}", $sheet['moderation_key']);
        $this->assertNull($sheet['hold']);
        $this->assertContains('report_received', array_column($sheet['history'], 'event'));
        $this->assertLessThanOrEqual(10, count($sheet['history']));
    }

    public function test_the_sheet_of_a_held_listing_says_when_who_and_why(): void
    {
        $operator = User::factory()->create(['first_name' => 'Mariama', 'last_name' => 'Diallo']);
        $property = Property::factory()->create([
            'status' => PropertyStatus::Rejected,
            'platform_hold_at' => now(),
            'platform_hold_by_id' => $operator->id,
            'platform_hold_reason' => 'fraud',
            'rejection_reason' => 'Avance demandée avant visite.',
        ]);
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);

        $hold = $this->getJson("/api/admin/properties/{$property->id}")->assertOk()->json('data.hold');

        $this->assertSame('fraud', $hold['reason_code']);
        $this->assertSame('Avance demandée avant visite.', $hold['reason']);
        $this->assertSame(['id' => $operator->id, 'name' => 'Mariama Diallo'], $hold['by']);
        $this->assertNotNull($hold['at']);
    }

    /**
     * TCK-3053 (clôture du 2026-12-04) — la vignette de 64 px de la carte du téléphone : `include=mainPhoto` sert
     * `main_photo_url` (conversion publique `thumbnail`, filigrane respecté), sans requête de plus par bien ; sans
     * l'inclusion, la clé est absente et aucun média n'est lu.
     */
    public function test_main_photo_is_served_on_include_without_a_query_per_row(): void
    {
        $agency = Agency::factory()->create();
        $avecPhoto = function () use ($agency): Property {
            $property = Property::factory()->published()->create(['agency_id' => $agency->id]);
            $property->addMedia(UploadedFile::fake()->image('photo.jpg'))->toMediaCollection('photos');

            return $property;
        };
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $url = '/api/admin/properties?fields[properties]='.self::FIELDS.'&include=address,agency,mainPhoto&per_page=20';
        $count = function () use ($url): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $rows = $this->getJson($url)->assertOk()->json('data');
            DB::disableQueryLog();
            foreach ($rows as $row) {
                $this->assertIsString($row['main_photo_url']);
            }

            return count(DB::getQueryLog());
        };

        $avecPhoto();
        $avecPhoto();
        $two = $count();
        for ($i = 0; $i < 18; $i++) {
            $avecPhoto();
        }
        $twenty = $count();
        $this->assertSame($two, $twenty, 'une requête de plus par bien');

        $sans = Property::factory()->published()->create(['agency_id' => $agency->id]);
        $row = collect($this->getJson($url)->assertOk()->json('data'))->firstWhere('id', $sans->id);
        $this->assertNull($row['main_photo_url']);

        $this->assertArrayNotHasKey('main_photo_url', $this->liste()['data'][0]);
    }
}
