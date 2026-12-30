<?php

namespace Tests\Feature\Api;

use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Services\Payments\PaymentGatewayService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\Support\FakeWave;
use Tests\TestCase;

/**
 * TCK-1914 (P170.01, décision du porteur) — le client ne paie pas une réservation close ; TCK-3468 (P280.04, qui
 * revient sur P170.01 pour le séjour) — ni un séjour que personne n'a encore accepté : `confirmed` seulement. L'API dérivait le reste dû sans lire le statut de la réservation : sur une réservation
 * annulée, refusée ou expirée, le client ouvrait une ligne `pending` que la passerelle jugeait payable.
 */
class BookingPaymentBookingStatusTest extends TestCase
{
    use BuildsBookingStakeholders, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->buildStakeholders();
    }

    /** @return array<string, array{BookingStatus}> */
    public static function statutsNonPayables(): array
    {
        return [
            'cancelled' => [BookingStatus::Cancelled],
            'rejected' => [BookingStatus::Rejected],
            'expired' => [BookingStatus::Expired],
            'completed' => [BookingStatus::Completed],
        ];
    }

    private function booking(BookingStatus $status, BookingKind $kind = BookingKind::Stay): Booking
    {
        return $this->bookingOfClient([
            'kind' => $kind,
            'status' => $status,
            'total_amount' => 100_000,
            'deposit_amount' => 30_000,
        ]);
    }

    #[DataProvider('statutsNonPayables')]
    public function test_le_client_ne_paie_pas_une_reservation_hors_pending_et_confirmed(BookingStatus $status): void
    {
        $booking = $this->booking($status);
        Sanctum::actingAs($this->client);

        $this->postJson("/api/bookings/{$booking->id}/payments", [])
            ->assertStatus(422)
            ->assertJsonPath('code', 'booking_payment.booking_not_payable');

        $this->assertSame(0, $booking->payments()->count());
    }

    public function test_le_client_paie_un_sejour_confirme(): void
    {
        $booking = $this->booking(BookingStatus::Confirmed);
        Sanctum::actingAs($this->client);

        $this->assertTrue($this->abilities($booking)['pay']);
        $this->postJson("/api/bookings/{$booking->id}/payments", [])
            ->assertCreated()
            ->assertJsonPath('data.amount', 30000);
    }

    public function test_le_client_ne_paie_pas_un_sejour_que_personne_n_a_encore_accepte(): void
    {
        $booking = $this->booking(BookingStatus::Pending);
        Sanctum::actingAs($this->client);

        $this->assertFalse($this->abilities($booking)['pay']);
        $this->withHeader('Accept-Language', 'fr')->postJson("/api/bookings/{$booking->id}/payments", [])
            ->assertStatus(422)
            ->assertJsonPath('code', 'booking_payment.booking_not_confirmed')
            ->assertJsonPath('message', 'Cette demande n\'est pas encore acceptée : l\'acompte se paie une fois la réservation confirmée.');
        $this->assertSame(0, $booking->payments()->count());
    }

    /** Une ligne attendue saisie par l'agence sur la demande ne s'ouvre pas en ligne avant l'acceptation. */
    public function test_une_ligne_du_personnel_ne_s_ouvre_en_ligne_qu_une_fois_le_sejour_accepte(): void
    {
        $wave = $this->wave();
        $booking = $this->booking(BookingStatus::Pending);
        $payment = $this->pendingLine($booking, ['collector_id' => $this->agent->id]);
        Sanctum::actingAs($this->client);

        $this->assertFalse($this->abilities($booking)['ligne']);
        $this->postJson("/api/booking-payments/{$payment->id}/initiate", ['provider' => 'wave'])
            ->assertStatus(422)
            ->assertJsonPath('code', 'booking_payment.booking_not_confirmed');
        $this->assertCount(0, $wave->checkouts);

        $booking->update(['status' => BookingStatus::Confirmed]);
        $this->assertTrue($this->abilities($booking)['ligne']);
        $this->postJson("/api/booking-payments/{$payment->id}/initiate", ['provider' => 'wave'])->assertOk();
    }

    /** @return array<string, array{bool}> */
    public static function ouvertAvantLaRegle(): array
    {
        return ['la ligne créée par le client' => [true], 'la ligne du personnel, checkout ouvert' => [false]];
    }

    /** « Un paiement déjà ouvert sur une demande `pending` au moment de la livraison suit son cours. » */
    #[DataProvider('ouvertAvantLaRegle')]
    public function test_un_paiement_deja_ouvert_sur_une_demande_en_attente_suit_son_cours(bool $duClient): void
    {
        $this->wave();
        $booking = $this->booking(BookingStatus::Pending);
        $payment = $this->pendingLine($booking, $duClient
            ? ['collector_id' => $this->client->id]
            : ['collector_id' => $this->agent->id, 'metadata' => ['gateway' => ['provider' => 'wave', 'transaction_id' => 'cos-ancien', 'initiated_at' => now()->subHour()->toIso8601String()]]]);
        Sanctum::actingAs($this->client);

        $this->assertTrue($this->abilities($booking)['ligne']);
        $this->postJson("/api/booking-payments/{$payment->id}/initiate", ['provider' => 'wave'])->assertOk();
    }

    /** La règle ne vise que le séjour : ce que la passerelle juge d'une candidature ou d'une offre ne change pas. */
    public function test_une_candidature_et_une_offre_en_attente_ne_changent_pas(): void
    {
        foreach ([BookingKind::Application, BookingKind::Offer] as $nature) {
            $booking = $this->booking(BookingStatus::Pending, $nature);
            $payment = $this->pendingLine($booking, ['collector_id' => $this->agent->id]);
            Sanctum::actingAs($this->client);

            $this->assertTrue(app(PaymentGatewayService::class)->isPayable($payment->fresh()), $nature->value);
            $this->postJson("/api/bookings/{$booking->id}/payments", [])
                ->assertStatus(422)
                ->assertJsonPath('code', 'booking_payment.not_a_stay');
        }
    }

    #[DataProvider('statutsNonPayables')]
    public function test_la_passerelle_refuse_la_ligne_d_une_reservation_hors_pending_et_confirmed(BookingStatus $status): void
    {
        $payment = $this->pendingLine($this->booking($status));

        $this->assertFalse(app(PaymentGatewayService::class)->isPayable($payment->fresh()));
    }

    public function test_la_passerelle_accepte_la_ligne_d_une_reservation_confirmee(): void
    {
        $payment = $this->pendingLine($this->booking(BookingStatus::Confirmed));

        $this->assertTrue(app(PaymentGatewayService::class)->isPayable($payment->fresh()));
    }

    /** @return array{pay: bool, ligne: bool|null} le geste de la fiche, et celui de sa première ligne */
    private function abilities(Booking $booking): array
    {
        $fiche = $this->getJson("/api/bookings/{$booking->id}")->assertOk()->json('data');

        return ['pay' => $fiche['abilities']['pay'], 'ligne' => $fiche['booking_payments'][0]['abilities']['pay'] ?? null];
    }

    private function wave(): FakeWave
    {
        Integration::factory()->create([
            'agency_id' => $this->agency->id, 'provider' => 'wave', 'is_active' => true,
            'credentials' => ['api_key' => 'wave_test_key', 'webhook_secret' => 'wave_secret'],
        ]);

        return FakeWave::install();
    }

    /** @param  array<string, mixed>  $attributes */
    private function pendingLine(Booking $booking, array $attributes = []): BookingPayment
    {
        return BookingPayment::factory()->create([
            ...$attributes,
            'booking_id' => $booking->id,
            'amount' => 30_000,
            'currency' => Currency::XOF,
            'payment_type' => BookingPaymentType::Deposit,
            'status' => PaymentStatus::Pending,
            'paid_at' => null,
        ]);
    }
}
