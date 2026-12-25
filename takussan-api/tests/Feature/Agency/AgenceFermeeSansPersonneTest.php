<?php

namespace Tests\Feature\Agency;

use App\Domain\Notifications\NotificationCode;
use App\Jobs\SendPropertyVisitReminders;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Integration;
use App\Models\PropertyVisit;
use App\Notifications\CodedNotification;
use App\Services\Agency\PresenceDansLAgence;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\Support\FakeWave;
use Tests\TestCase;

/**
 * P318.04 (TCK-3732 ; ADR-0048, amendement du 2026-12-25, point 4) — l'agence est fermée et n'a plus ni personnel ni
 * bailleur actif : l'acompte d'un séjour ne s'ouvre plus, et le rappel d'une visite devient l'avis qu'elle n'est pas assurée.
 */
class AgenceFermeeSansPersonneTest extends TestCase
{
    use BuildsBookingStakeholders, RefreshDatabase;

    private FakeWave $wave;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->buildStakeholders();
        Integration::factory()->create([
            'agency_id' => $this->agency->id, 'provider' => 'wave', 'is_active' => true,
            'credentials' => ['api_key' => 'wave_test_key', 'webhook_secret' => 'wave_secret'],
        ]);
        $this->wave = FakeWave::install();
    }

    public function test_l_acompte_d_un_sejour_ne_s_ouvre_plus_et_le_client_annule_encore(): void
    {
        $sejour = $this->sejour();
        $ligne = $this->ligne($sejour);
        $this->fermer();
        Sanctum::actingAs($this->client);

        $this->assertSame([false, false], $this->droits($sejour));
        $this->postJson("/api/bookings/{$sejour->id}/payments", [])->assertStatus(422)->assertJsonPath('code', 'booking_payment.agency_closed');
        $this->postJson("/api/booking-payments/{$ligne->id}/initiate", ['provider' => 'wave'])
            ->assertStatus(422)->assertJsonPath('code', 'booking_payment.agency_closed');
        $this->assertCount(0, $this->wave->checkouts);
        $this->assertSame(1, $sejour->payments()->count());

        $this->postJson("/api/bookings/{$sejour->id}/cancel")->assertOk();
    }

    public function test_avec_un_bailleur_actif_le_sejour_se_paie_encore(): void
    {
        $sejour = $this->sejour();
        $ligne = $this->ligne($sejour);
        $this->fermer(avecBailleur: true);
        Sanctum::actingAs($this->client);

        $this->assertSame([true, true], $this->droits($sejour));
        $this->postJson("/api/booking-payments/{$ligne->id}/initiate", ['provider' => 'wave'])->assertOk();
    }

    public function test_avec_du_personnel_le_sejour_se_paie_encore(): void
    {
        $sejour = $this->sejour();
        $ligne = $this->ligne($sejour);
        $this->landlord->ownerProfiles()->delete();
        $this->agency->forceFill(['status' => AgencyStatus::Inactive])->save();
        Sanctum::actingAs($this->client);

        $this->postJson("/api/booking-payments/{$ligne->id}/initiate", ['provider' => 'wave'])->assertOk();
    }

    public function test_le_visiteur_apprend_une_fois_que_la_visite_n_est_pas_assuree(): void
    {
        $this->visiteDeDemain();
        $this->fermer();

        $this->rappeler();
        $this->rappeler();
        $this->travel(23)->hours();
        $this->rappeler();

        $this->assertSame([NotificationCode::VisitAgencyClosed], $this->avis());
    }

    public function test_avec_un_bailleur_actif_le_rappel_ne_change_pas(): void
    {
        $this->visiteDeDemain();
        $this->fermer(avecBailleur: true);

        $this->rappeler();

        $this->assertSame([NotificationCode::VisitReminder], $this->avis());
    }

    /** Active, l'agence n'est pas fermée, même sans personne : la console peut y nommer quelqu'un. */
    public function test_une_agence_active_n_est_pas_fermee(): void
    {
        $this->fermer();
        $this->assertTrue(PresenceDansLAgence::fermeeSansPersonne($this->agency->fresh()));
        $this->agency->forceFill(['status' => AgencyStatus::Active])->save();
        $this->assertFalse(PresenceDansLAgence::fermeeSansPersonne($this->agency->fresh()));
    }

    private function fermer(bool $avecBailleur = false): void
    {
        $this->agent->agentProfiles()->delete();
        if (! $avecBailleur) {
            $this->landlord->ownerProfiles()->delete();
        }
        $this->agency->forceFill(['status' => AgencyStatus::Inactive])->save();
    }

    private function sejour(): Booking
    {
        return $this->bookingOfClient(['kind' => BookingKind::Stay, 'status' => BookingStatus::Confirmed, 'total_amount' => 100_000, 'deposit_amount' => 30_000]);
    }

    private function ligne(Booking $sejour): BookingPayment
    {
        return BookingPayment::factory()->create([
            'booking_id' => $sejour->id, 'collector_id' => $this->agent->id, 'amount' => 30_000, 'currency' => Currency::XOF,
            'payment_type' => BookingPaymentType::Deposit, 'status' => PaymentStatus::Pending, 'paid_at' => null,
        ]);
    }

    /** @return array{0: bool, 1: bool} payer le séjour, payer sa ligne */
    private function droits(Booking $sejour): array
    {
        $fiche = $this->getJson("/api/bookings/{$sejour->id}")->assertOk()->json('data');

        return [$fiche['abilities']['pay'], $fiche['booking_payments'][0]['abilities']['pay']];
    }

    private function visiteDeDemain(): PropertyVisit
    {
        $visite = PropertyVisit::factory()->create([
            'property_id' => $this->property->id, 'visitor_id' => $this->client->id, 'agent_id' => null,
            'status' => VisitStatus::Confirmed, 'scheduled_at' => now()->addDays(3),
        ]);
        $this->travelTo($visite->scheduled_at->copy()->subDay());

        return $visite;
    }

    private function rappeler(): void
    {
        (new SendPropertyVisitReminders)->handle();
    }

    /** @return list<NotificationCode> */
    private function avis(): array
    {
        return Notification::sent($this->client, CodedNotification::class)->map(fn (CodedNotification $n) => $n->code)->values()->all();
    }
}
