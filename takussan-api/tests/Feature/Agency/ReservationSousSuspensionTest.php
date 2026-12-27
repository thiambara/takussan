<?php

namespace Tests\Feature\Agency;

use App\Jobs\ExpireBookings;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Notifications\BookingExpiredNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\Support\FakeWave;
use Tests\Support\SuspensionDAgence;
use Tests\TestCase;

/**
 * TCK-3605 (P295.04 ; ADR-0048, amendement du 2026-12-25, points 2 et 3) — le client d'une agence suspendue : la demande
 * qu'elle ne peut plus accepter ne se paie pas, la réservation confirmée se paie, les deux s'annulent.
 */
class ReservationSousSuspensionTest extends TestCase
{
    use BuildsBookingStakeholders, RefreshDatabase, SuspensionDAgence;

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

    /** @return array<string, array{BookingKind}> */
    public static function natures(): array
    {
        return ['séjour' => [BookingKind::Stay], 'candidature' => [BookingKind::Application], 'offre' => [BookingKind::Offer]];
    }

    #[DataProvider('natures')]
    public function test_une_demande_en_attente_ne_se_paie_pas_et_s_annule(BookingKind $nature): void
    {
        $demande = $this->reservation(BookingStatus::Pending, $nature);
        $ligne = $this->ligne($demande);
        $this->suspendreParLaConsole($this->agency);
        Sanctum::actingAs($this->client);

        $this->assertSame(['pay' => false, 'ligne' => false], $this->droits($demande));
        $this->postJson("/api/bookings/{$demande->id}/payments", [])->assertStatus(423)->assertJsonPath('code', 'agency.suspended');
        $this->postJson("/api/booking-payments/{$ligne->id}/initiate", ['provider' => 'wave'])->assertStatus(423);
        $this->assertCount(0, $this->wave->checkouts);
        $this->assertSame(1, $demande->payments()->count());

        $this->postJson("/api/bookings/{$demande->id}/cancel")->assertOk();
        $this->assertSame(BookingStatus::Cancelled, $demande->fresh()->status);
    }

    public function test_une_reservation_confirmee_se_paie_et_s_annule(): void
    {
        $reservation = $this->reservation(BookingStatus::Confirmed);
        $ligne = $this->ligne($reservation);
        $this->suspendreParLaConsole($this->agency);
        Sanctum::actingAs($this->client);

        $this->assertSame(['pay' => true, 'ligne' => true], $this->droits($reservation));
        $this->postJson("/api/booking-payments/{$ligne->id}/initiate", ['provider' => 'wave'])->assertOk();
        $this->postJson("/api/bookings/{$reservation->id}/cancel")->assertOk();
    }

    public function test_un_paiement_deja_ouvert_sur_une_demande_suit_son_cours(): void
    {
        $demande = $this->reservation(BookingStatus::Pending);
        $ligne = $this->ligne($demande, ['collector_id' => $this->client->id]);
        $this->suspendreParLaConsole($this->agency);
        Sanctum::actingAs($this->client);

        $this->assertTrue($this->droits($demande)['ligne']);
        $this->postJson("/api/booking-payments/{$ligne->id}/initiate", ['provider' => 'wave'])->assertOk();
    }

    public function test_seul_le_client_annule(): void
    {
        $demande = $this->reservation(BookingStatus::Pending);
        $this->suspendreParLaConsole($this->agency);

        foreach ([$this->agent, $this->landlord] as $autre) {
            Sanctum::actingAs($autre);
            $this->postJson("/api/bookings/{$demande->id}/cancel")->assertStatus(423);
        }
        $this->assertSame(BookingStatus::Pending, $demande->fresh()->status);
    }

    public function test_l_avis_d_expiration_dit_que_l_agence_est_suspendue_meme_levee_avant_l_envoi(): void
    {
        $demande = $this->reservation(BookingStatus::Pending);
        $demande->update(['expires_at' => now()->subHour()]);
        $this->suspendreParLaConsole($this->agency);

        (new ExpireBookings)->handle();
        $this->leverParLaConsole($this->agency);

        [$courriel, $cloche] = $this->avisDuClient();
        $this->assertStringContainsString('est suspendue', $courriel);
        $this->assertStringContainsString('est suspendue', $cloche);
        $this->assertStringNotContainsString('pas reçu de réponse', $courriel);
        $this->assertStringNotContainsString('nouvelle demande', $courriel);
    }

    public function test_l_avis_d_une_agence_active_ne_change_pas(): void
    {
        $this->reservation(BookingStatus::Pending)->update(['expires_at' => now()->subHour()]);

        (new ExpireBookings)->handle();

        [$courriel, $cloche] = $this->avisDuClient();
        $this->assertStringContainsString('pas reçu de réponse', $courriel);
        $this->assertStringContainsString('nouvelle demande', $courriel);
        $this->assertStringNotContainsString('suspendue', $courriel.$cloche);
    }

    /** @return array{0: string, 1: string} le courriel, puis le corps de la cloche */
    private function avisDuClient(): array
    {
        app()->setLocale('fr');
        $avis = unserialize(serialize(Notification::sent($this->client, BookingExpiredNotification::class)->sole()));

        return [implode("\n", $avis->toMail($this->client)->introLines), $avis->toArray($this->client)['body']];
    }

    private function reservation(BookingStatus $statut, BookingKind $nature = BookingKind::Stay): Booking
    {
        return $this->bookingOfClient(['kind' => $nature, 'status' => $statut, 'total_amount' => 100_000, 'deposit_amount' => 30_000]);
    }

    /** @param  array<string, mixed>  $attributs */
    private function ligne(Booking $booking, array $attributs = []): BookingPayment
    {
        return BookingPayment::factory()->create($attributs + [
            'booking_id' => $booking->id, 'collector_id' => $this->agent->id, 'amount' => 30_000, 'currency' => Currency::XOF,
            'payment_type' => BookingPaymentType::Deposit, 'status' => PaymentStatus::Pending, 'paid_at' => null,
        ]);
    }

    /** @return array{pay: bool, ligne: bool} */
    private function droits(Booking $booking): array
    {
        $fiche = $this->getJson("/api/bookings/{$booking->id}")->assertOk()->json('data');

        return ['pay' => $fiche['abilities']['pay'], 'ligne' => $fiche['booking_payments'][0]['abilities']['pay']];
    }
}
