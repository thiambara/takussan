<?php

namespace Tests\Feature\Api;

use App\Models\Booking;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * P130.04 (TCK-1708) — un bien qui porte une réservation confirmée ou une visite à venir ne se
 * supprime pas : `422`, comme le client et le garant sous bail ouvert.
 *
 * Avant, `DELETE /api/properties/{id}` rendait 204, et la réservation restait `confirmed`, la
 * visite `scheduled`, sur un bien que plus personne ne voyait.
 */
class PropertySuppressionEngagementsTest extends TestCase
{
    use RefreshDatabase;

    /** @return array{User, Property} */
    private function bien(): array
    {
        $owner = User::factory()->create();

        return [$owner, Property::factory()->create(['user_id' => $owner->id])];
    }

    public function test_une_reservation_confirmee_refuse_la_suppression(): void
    {
        [$owner, $property] = $this->bien();
        $booking = Booking::factory()->create(['property_id' => $property->id, 'status' => BookingStatus::Confirmed]);
        Sanctum::actingAs($owner);

        $this->deleteJson("/api/properties/{$property->id}")
            ->assertStatus(422)
            ->assertJsonPath('code', 'property.has_confirmed_booking');

        $this->assertNotSoftDeleted($property);
        $this->assertSame(BookingStatus::Confirmed, $booking->refresh()->status);
    }

    public function test_une_visite_a_venir_refuse_la_suppression(): void
    {
        foreach ([VisitStatus::Scheduled, VisitStatus::Confirmed] as $status) {
            [$owner, $property] = $this->bien();
            PropertyVisit::factory()->create([
                'property_id' => $property->id,
                'status' => $status,
                'scheduled_at' => now()->addDays(2),
            ]);
            Sanctum::actingAs($owner);

            $this->deleteJson("/api/properties/{$property->id}")
                ->assertStatus(422)
                ->assertJsonPath('code', 'property.has_upcoming_visit');

            $this->assertNotSoftDeleted($property);
        }
    }

    public function test_sans_engagement_a_venir_le_bien_se_supprime(): void
    {
        [$owner, $property] = $this->bien();
        // Témoins : ni une réservation en attente ou annulée, ni une visite passée ou annulée ne
        // retiennent le bien.
        foreach ([BookingStatus::Pending, BookingStatus::Cancelled] as $status) {
            Booking::factory()->create(['property_id' => $property->id, 'status' => $status]);
        }
        PropertyVisit::factory()->create(['property_id' => $property->id, 'status' => VisitStatus::Scheduled, 'scheduled_at' => now()->subDay()]);
        PropertyVisit::factory()->create(['property_id' => $property->id, 'status' => VisitStatus::Cancelled, 'scheduled_at' => now()->addDay()]);
        Sanctum::actingAs($owner);

        $this->deleteJson("/api/properties/{$property->id}")->assertNoContent();

        $this->assertSoftDeleted($property);
    }

    /** P267.05 (TCK-3255) — en cours, en préavis ou en signature : le bail retient le bien. */
    public function test_un_bail_ouvert_refuse_la_suppression(): void
    {
        foreach (LeaseStatus::cases() as $status) {
            [$owner, $property] = $this->bien();
            $lease = Lease::factory()->create(['property_id' => $property->id, 'agency_id' => $property->agency_id, 'status' => $status]);
            Sanctum::actingAs($owner);

            $reponse = $this->deleteJson("/api/properties/{$property->id}");

            if (in_array($status, [LeaseStatus::Active, LeaseStatus::Terminating, LeaseStatus::PendingSignature], true)) {
                $this->assertSame([422, 'property.has_open_lease'], [$reponse->status(), $reponse->json('code')], $status->value);
                $this->assertNotSoftDeleted($property);
            } else {
                $this->assertSame(204, $reponse->status(), $status->value);
                $this->assertSoftDeleted($property);
            }
            $this->assertSame($status, $lease->refresh()->status);
        }
    }

    /** P267.05 — l'envoi en signature prend le bien : la suppression relit ses engagements sous ce même verrou. */
    public function test_la_suppression_juge_sous_le_verrou_du_bien(): void
    {
        [$owner, $property] = $this->bien();
        Sanctum::actingAs($owner);
        $verrou = $lecture = null;
        $n = 0;
        DB::listen(function (QueryExecuted $q) use (&$verrou, &$lecture, &$n): void {
            $n++;
            if (str_contains($q->sql, 'from "properties"') && str_contains($q->sql, 'for update')) {
                $verrou ??= $n;
            }
            if (str_contains($q->sql, 'from "leases"') && str_contains($q->sql, '"status" in')) {
                $lecture = $n;
            }
        });

        $this->deleteJson("/api/properties/{$property->id}")->assertNoContent();

        $this->assertNotNull($verrou);
        $this->assertGreaterThan($verrou, $lecture);
    }
}
