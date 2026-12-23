<?php

namespace Tests\Feature\Payments;

use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\Support\FakeWave;
use Tests\TestCase;

/**
 * Qui ouvre un paiement en ligne (`POST /api/{type}/{id}/initiate`) : le payeur, et lui seul. L'aptitude
 * servie avec la fiche (`abilities.pay`, ADR-0139) égale le verdict de la route, lecteur par lecteur et
 * statut par statut ; `providers`, que lit le sélecteur, suit la même règle.
 *
 * TCK-3203 (P257.08) : l'acompte d'une réservation.
 */
class QuiOuvreLePaiementEnLigneTest extends TestCase
{
    use BuildsBookingStakeholders, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        FakeWave::install();
        $this->buildStakeholders();
        Integration::factory()->create([
            'agency_id' => $this->agency->id,
            'provider' => 'wave',
            'is_active' => true,
            'credentials' => ['api_key' => 'wave_test_key', 'webhook_secret' => 'wave_secret'],
        ]);
    }

    /** @return array<string, User> */
    private function lecteurs(): array
    {
        return [
            'client' => $this->client,
            'agent' => $this->agent,
            'administrateur' => $this->agencyAdmin($this->agency),
            'bailleur' => $this->landlord,
        ];
    }

    private function acompte(Booking $reservation, PaymentStatus $statut = PaymentStatus::Pending): BookingPayment
    {
        return $this->paidDeposit($reservation, 10_000, $statut);
    }

    private function pay(User $lecteur, Booking $reservation, BookingPayment $paiement): bool
    {
        Sanctum::actingAs($lecteur);
        $lignes = $this->getJson("/api/bookings/{$reservation->id}")->assertOk()->json('data.booking_payments');

        return collect($lignes)->firstWhere('id', $paiement->id)['abilities']['pay'];
    }

    public function test_seul_le_client_de_la_reservation_ouvre_le_paiement_en_ligne(): void
    {
        foreach ($this->lecteurs() as $qui => $lecteur) {
            $reservation = $this->bookingOfClient(['status' => BookingStatus::Confirmed, 'total_amount' => 20_000, 'deposit_amount' => 10_000]);
            $paiement = $this->acompte($reservation);
            $estLeClient = $qui === 'client';

            $this->assertSame($estLeClient, $this->pay($lecteur, $reservation, $paiement), "{$qui} : l'aptitude");
            $this->getJson("/api/booking-payments/{$paiement->id}/providers")->assertStatus($estLeClient ? 200 : 403);
            $this->postJson("/api/booking-payments/{$paiement->id}/initiate", ['provider' => 'wave'])->assertStatus($estLeClient ? 200 : 403);
            $this->assertSame($estLeClient, $paiement->refresh()->transaction_id !== null, "{$qui} : un paiement ouvert");
        }
    }

    public function test_l_aptitude_egale_le_verdict_de_la_route_statut_par_statut(): void
    {
        $lecteurs = $this->lecteurs();
        $offerts = 0;
        foreach ([BookingStatus::Pending, BookingStatus::Confirmed, BookingStatus::Cancelled, BookingStatus::Completed] as $statut) {
            foreach (PaymentStatus::cases() as $etat) {
                foreach ($lecteurs as $qui => $lecteur) {
                    $reservation = $this->bookingOfClient(['status' => $statut, 'total_amount' => 20_000]);
                    $paiement = $this->acompte($reservation, $etat);
                    $offert = $this->pay($lecteur, $reservation, $paiement);
                    $ouvert = $this->postJson("/api/booking-payments/{$paiement->id}/initiate", ['provider' => 'wave']);

                    $this->assertSame($offert, $ouvert->isOk(), "{$qui}, réservation {$statut->value}, paiement {$etat->value} : la route rend {$ouvert->status()}");
                    $offerts += (int) $offert;
                }
            }
        }
        $this->assertGreaterThan(0, $offerts);
    }

    /** Une caution attendue se paie encore quand le séjour est réglé : l'aptitude est celle de la LIGNE. */
    public function test_une_caution_attendue_se_paie_apres_le_sejour(): void
    {
        $reservation = $this->bookingOfClient(['status' => BookingStatus::Confirmed, 'total_amount' => 20_000]);
        $this->paidDeposit($reservation, 20_000);
        $caution = $this->acompte($reservation);
        $caution->update(['payment_type' => BookingPaymentType::SecurityDeposit]);

        $this->assertTrue($this->pay($this->client, $reservation, $caution));
        $this->postJson("/api/booking-payments/{$caution->id}/initiate", ['provider' => 'wave'])->assertOk();
    }

    /** Le personnel et le bailleur gardent ce que l'ouverture ne couvrait pas : enregistrer, et vérifier. */
    public function test_le_personnel_et_le_bailleur_gardent_l_enregistrement_et_la_verification(): void
    {
        foreach (['agent' => $this->agent, 'bailleur' => $this->landlord] as $qui => $lecteur) {
            $reservation = $this->bookingOfClient(['status' => BookingStatus::Confirmed, 'total_amount' => 20_000]);
            $paiement = $this->acompte($reservation);
            Sanctum::actingAs($lecteur);

            $this->postJson("/api/bookings/{$reservation->id}/payments", ['amount' => 5_000, 'payment_type' => 'deposit', 'payment_method' => 'cash'])
                ->assertCreated();
            $this->assertTrue($lecteur->can('update', $paiement), $qui);
        }
    }
}
