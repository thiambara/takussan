<?php

namespace Tests\Feature\Api\PropertyCalendar;

use App\Models\Agency;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\PropertyCalendarFeed;
use App\Models\PropertyUnavailability;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\TestCase;

/**
 * TCK-596 §3B (AC8, ADR-0041 §3-§4) — le flux iCal d'export d'un bien : réservations confirmées et
 * blocages manuels, aucune donnée personnelle, un jeton haché que la régénération tue.
 */
class IcalExportTest extends TestCase
{
    use BuildsBookingStakeholders, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->buildStakeholders();
    }

    private function day(int $offset): string
    {
        return now()->addDays($offset)->toDateString();
    }

    private function ymd(int $offset): string
    {
        return now()->addDays($offset)->format('Ymd');
    }

    /** Le chemin relatif de l'URL d'export rendue une fois. */
    private function generate(): string
    {
        Sanctum::actingAs($this->landlord);
        $url = $this->postJson("/api/properties/{$this->property->id}/ical-token")->assertCreated()->json('data.url');
        $this->assertMatchesRegularExpression('#/ical/[0-9a-f]{64}\.ics$#', $url);

        return (string) parse_url($url, PHP_URL_PATH);
    }

    public function test_the_feed_carries_confirmed_stays_and_manual_blocks_and_no_personal_data(): void
    {
        $this->client->update(['first_name' => 'Aïssatou', 'last_name' => 'Diallo', 'phone' => '+221771234567']);
        $confirmed = $this->bookingOfClient([
            'status' => BookingStatus::Confirmed, 'confirmed_at' => now(),
            'start_date' => $this->day(10), 'end_date' => $this->day(13),
        ]);
        $this->bookingOfClient(['status' => BookingStatus::Pending, 'start_date' => $this->day(20), 'end_date' => $this->day(22)]);
        PropertyUnavailability::query()->create([
            'property_id' => $this->property->id, 'starts_on' => $this->day(30), 'ends_on' => $this->day(31),
            'source' => 'manual', 'reason' => 'Mariage de ma sœur',
        ]);
        $feed = PropertyCalendarFeed::query()->create([
            'property_id' => $this->property->id, 'url' => 'https://cal.example.com/a.ics', 'url_host' => 'cal.example.com',
        ]);
        PropertyUnavailability::query()->create([
            'property_id' => $this->property->id, 'starts_on' => $this->day(40), 'ends_on' => $this->day(42),
            'source' => 'ical', 'calendar_feed_id' => $feed->id, 'external_uid' => 'echo@airbnb',
        ]);

        $path = $this->generate();
        $this->app['auth']->forgetGuards();

        $response = $this->get($path)->assertOk();
        $this->assertSame('text/calendar; charset=utf-8', $response->headers->get('Content-Type'));
        $body = $response->getContent();

        $this->assertStringContainsString('DTSTART;VALUE=DATE:'.$this->ymd(10), $body);
        $this->assertStringContainsString('DTEND;VALUE=DATE:'.$this->ymd(13), $body);
        $this->assertStringContainsString('DTSTART;VALUE=DATE:'.$this->ymd(30), $body);
        $this->assertStringContainsString('SUMMARY:Réservé', $body);
        $this->assertStringContainsString('SUMMARY:Indisponible', $body);
        // Ni la demande en attente, ni l'écho d'un flux importé.
        $this->assertStringNotContainsString($this->ymd(20), $body);
        $this->assertStringNotContainsString($this->ymd(40), $body);
        // Aucune donnée personnelle.
        foreach (['Aïssatou', 'Diallo', '221771234567', '771234567', $confirmed->reference_number, 'Mariage', $this->client->email] as $secret) {
            $this->assertStringNotContainsString((string) $secret, $body);
        }
        $this->assertNull($response->headers->get('Set-Cookie'));
    }

    /** TCK-3779 (P327.08, ADR-0041 § 5 amendé) — archivé ou vendu, le bien exporte ce qui l'occupe encore, et cela seul. */
    #[DataProvider('statutsFermes')]
    public function test_a_closed_property_exports_only_what_still_occupies_it(PropertyStatus $statut): void
    {
        $sejour = $this->bookingOfClient(['status' => BookingStatus::Confirmed, 'confirmed_at' => now(), 'start_date' => $this->day(10), 'end_date' => $this->day(13)]);
        $this->bookingOfClient(['status' => BookingStatus::Confirmed, 'confirmed_at' => now(), 'start_date' => $this->day(-9), 'end_date' => $this->day(-6)]);
        PropertyUnavailability::query()->create([
            'property_id' => $this->property->id, 'starts_on' => $this->day(30), 'ends_on' => $this->day(31), 'source' => 'manual',
        ]);
        $path = $this->generate();
        $this->property->refresh()->update(['status' => $statut]);

        $body = $this->get($path)->assertOk()->getContent();
        $this->assertSame(1, substr_count($body, 'BEGIN:VEVENT'));
        $this->assertStringContainsString('DTSTART;VALUE=DATE:'.$this->ymd(10), $body);

        $this->travelTo(now()->addDays(13));
        $this->get($path)->assertOk();
        $this->travelTo(now()->addDay());
        $this->get($path)->assertNotFound();

        $this->travelBack();
        $sejour->update(['status' => BookingStatus::Cancelled]);
        $this->get($path)->assertNotFound();
    }

    #[DataProvider('statutsFermes')]
    public function test_a_closed_property_exports_an_ongoing_lease_until_its_end(PropertyStatus $statut): void
    {
        $bail = Lease::factory()->create([
            'property_id' => $this->property->id, 'agency_id' => $this->property->agency_id, 'type' => LeaseType::ResidentialRent,
            'status' => LeaseStatus::Active, 'start_date' => $this->day(-30), 'end_date' => $this->day(5),
        ]);
        $path = $this->generate();
        $this->property->refresh()->update(['status' => $statut]);

        $this->assertSame(1, substr_count($this->get($path)->assertOk()->getContent(), 'UID:lease-'.$bail->id.'@takussan'));

        // Échu sans que la tâche nocturne l'ait dit : il n'occupe plus rien.
        $this->travelTo(now()->addDays(6));
        $this->get($path)->assertNotFound();
    }

    /** L'import reste fermé, et un lien coupé reste coupé, même sous un séjour confirmé à venir. */
    #[DataProvider('statutsFermes')]
    public function test_a_closed_property_neither_imports_nor_reopens_a_cut_link(PropertyStatus $statut): void
    {
        $this->bookingOfClient(['status' => BookingStatus::Confirmed, 'confirmed_at' => now(), 'start_date' => $this->day(10), 'end_date' => $this->day(13)]);
        $path = $this->generate();
        $this->property->refresh()->update(['status' => $statut]);

        $this->postJson("/api/properties/{$this->property->id}/calendar-feeds", ['url' => 'https://cal.example.com/a.ics'])
            ->assertUnprocessable()->assertJsonPath('code', 'calendar_feed.property_closed');

        $this->deleteJson("/api/properties/{$this->property->id}/ical-token")->assertSuccessful();
        $this->get($path)->assertNotFound();
    }

    /** @return array<string, array{PropertyStatus}> */
    public static function statutsFermes(): array
    {
        return ['archivé' => [PropertyStatus::Archived], 'vendu' => [PropertyStatus::Sold]];
    }

    public function test_a_wrong_token_is_not_found(): void
    {
        $this->generate();

        $this->get('/ical/'.str_repeat('a', 64).'.ics')->assertNotFound();
        $this->get('/ical/not-a-token.ics')->assertNotFound();
    }

    public function test_regenerating_kills_the_previous_token(): void
    {
        $old = $this->generate();
        $new = $this->generate();
        $this->assertNotSame($old, $new);

        $this->get($old)->assertNotFound();
        $this->get($new)->assertOk();
    }

    /** Le jeton n'est stocké que haché, et l'empreinte ne ressort pas de l'API du bien. */
    public function test_the_token_is_stored_hashed_and_never_served_back(): void
    {
        $path = $this->generate();
        $token = basename($path, '.ics');

        $stored = $this->property->fresh()->ical_export_token_hash;
        $this->assertSame(hash('sha256', $token), $stored);
        $this->assertDatabaseMissing('properties', ['ical_export_token_hash' => $token]);

        $this->getJson("/api/properties/{$this->property->id}")
            ->assertOk()
            ->assertJsonMissingPath('data.ical_export_token_hash');
        $this->assertStringNotContainsString($stored, $this->getJson("/api/properties/{$this->property->id}")->getContent());
    }

    public function test_someone_who_cannot_edit_the_property_cannot_mint_a_token(): void
    {
        foreach ([$this->client, $this->agencyAgent(Agency::factory()->create())] as $user) {
            Sanctum::actingAs($user);
            $this->postJson("/api/properties/{$this->property->id}/ical-token")->assertForbidden();
        }

        $this->assertNull($this->property->fresh()->ical_export_token_hash);
    }

    /** TCK-3291 (P271.06, ADR-0041, amendement du 2026-12-23) — le personnel lit qu'un lien est actif, et rien d'autre. */
    public function test_the_staff_reads_whether_a_link_is_active_and_nothing_else(): void
    {
        Sanctum::actingAs($this->landlord);
        $route = "/api/properties/{$this->property->id}/ical-token";
        $this->getJson($route)->assertOk()->assertExactJson(['data' => ['active' => false]]);

        $this->generate();
        $this->getJson($route)->assertOk()->assertExactJson(['data' => ['active' => true]]);
    }

    /** TCK-3291 — couper : l'ancienne adresse rend 404, et plus aucun lien n'est actif. */
    public function test_cutting_the_link_kills_its_address(): void
    {
        $path = $this->generate();
        $this->get($path)->assertOk();
        $route = "/api/properties/{$this->property->id}/ical-token";

        $this->deleteJson($route)->assertNoContent();

        $this->get($path)->assertNotFound();
        $this->assertNull($this->property->fresh()->ical_export_token_hash);
        $this->getJson($route)->assertOk()->assertJsonPath('data.active', false);
        // Couper deux fois ne change rien ; un lien neuf se génère ensuite.
        $this->deleteJson($route)->assertNoContent();
        $this->get($this->generate())->assertOk();
        $this->get($path)->assertNotFound();
    }

    /** TCK-3291 — un bien supprimé puis restauré ne rouvre que le lien qui n'a pas été coupé. */
    public function test_restoring_a_property_reopens_only_a_link_that_was_not_cut(): void
    {
        $path = $this->generate();
        $this->property->fresh()->delete();
        $this->get($path)->assertNotFound();
        $this->property->fresh()->restore();
        $this->get($path)->assertOk();

        $this->deleteJson("/api/properties/{$this->property->id}/ical-token")->assertNoContent();
        $this->property->fresh()->delete();
        $this->property->fresh()->restore();
        $this->get($path)->assertNotFound();
    }

    /** TCK-3291 — lire l'état et couper se font sous le même droit que générer. */
    public function test_someone_who_cannot_edit_the_property_neither_reads_nor_cuts_the_link(): void
    {
        $path = $this->generate();
        $route = "/api/properties/{$this->property->id}/ical-token";

        foreach ([$this->client, $this->agencyAgent(Agency::factory()->create())] as $user) {
            Sanctum::actingAs($user);
            $this->getJson($route)->assertForbidden();
            $this->deleteJson($route)->assertForbidden();
        }
        $this->app['auth']->forgetGuards();
        $this->getJson($route)->assertUnauthorized();
        $this->deleteJson($route)->assertUnauthorized();

        $this->get($path)->assertOk();
    }
}
