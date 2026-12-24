<?php

namespace Tests\Feature\Booking;

use App\Models\Booking;
use App\Models\BookingCounterOffer;
use App\Models\BookingPayment;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CounterOfferStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\Support\FakeWave;
use Tests\TestCase;

/**
 * TCK-3245 (P267.06) — une demande en attente sur un bien supprimé ne s'accepte plus (agence, contre-offre) et ne se paie plus ;
 * elle se refuse et s'annule. Un paiement déjà ouvert chez l'opérateur s'encaisse comme avant.
 */
class DemandeSurUnBienSupprimeTest extends TestCase
{
    use BuildsBookingStakeholders, RefreshDatabase;

    private const CODE = 'booking.property_deleted';

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Http::preventStrayRequests();
        $this->buildStakeholders();
    }

    /** @return array<string, array{bool}> */
    public static function bien(): array
    {
        return ['en place' => [false], 'supprimé' => [true]];
    }

    private function demande(BookingKind $nature = BookingKind::Stay): Booking
    {
        return $this->bookingOfClient([
            'kind' => $nature, 'status' => BookingStatus::Pending, 'total_amount' => 100_000, 'deposit_amount' => 30_000,
            'start_date' => now()->addMonth(), 'end_date' => now()->addMonth()->addDays(5),
        ]);
    }

    private function supprimer(bool $supprime): void
    {
        if ($supprime) {
            $this->property->delete();
        }
    }

    /** @param  array<string, mixed>  $corps */
    private function par(User $qui, string $route, array $corps = []): TestResponse
    {
        Sanctum::actingAs($qui);

        return $this->postJson($route, $corps);
    }

    /** @return array<string, mixed> */
    private function fiche(User $qui, Booking $demande): array
    {
        Sanctum::actingAs($qui);

        return $this->getJson("/api/bookings/{$demande->id}")->assertOk()->json('data');
    }

    #[DataProvider('bien')]
    public function test_ac1_la_confirmation_est_refusee_le_refus_et_l_annulation_restent(bool $supprime): void
    {
        [$aConfirmer, $aRefuser, $aAnnuler] = [$this->demande(), $this->demande(), $this->demande()];
        $this->supprimer($supprime);

        foreach ([$this->agent, $this->landlord] as $lecteur) {
            $fiche = $this->fiche($lecteur, $aConfirmer);
            $this->assertSame([! $supprime, true, true], [$fiche['abilities']['confirm'], $fiche['abilities']['reject'], $fiche['abilities']['cancel']]);
            $this->assertSame($supprime, $fiche['property_deleted']);
        }

        $this->withHeader('Accept-Language', 'fr');
        $reponse = $this->par($this->agent, "/api/bookings/{$aConfirmer->id}/confirm");
        if ($supprime) {
            $reponse->assertStatus(422)->assertJsonPath('code', self::CODE)
                ->assertJsonPath('message', 'Ce bien a été supprimé : la demande ne peut plus être acceptée. Refusez-la pour prévenir le client.');
        } else {
            $reponse->assertOk();
        }
        $this->assertSame($supprime ? BookingStatus::Pending : BookingStatus::Confirmed, $aConfirmer->fresh()->status);

        $this->par($this->agent, "/api/bookings/{$aRefuser->id}/reject", ['reason' => 'Le logement n\'est plus à louer'])->assertOk();
        $this->par($this->agent, "/api/bookings/{$aAnnuler->id}/cancel")->assertOk();
    }

    #[DataProvider('bien')]
    public function test_ac1_la_contre_offre_acceptee_est_refusee_et_reste_en_attente(bool $supprime): void
    {
        $offre = $this->demande(BookingKind::Offer);
        $contreOffre = BookingCounterOffer::create([
            'booking_id' => $offre->id, 'amount' => 90_000, 'created_by_id' => $this->agent->id, 'status' => CounterOfferStatus::Pending, 'valid_until' => now()->addWeek(),
        ]);
        $this->supprimer($supprime);

        $reponse = $this->par($this->client, "/api/bookings/{$offre->id}/counter-offers/{$contreOffre->id}/accept");
        $supprime ? $reponse->assertStatus(422)->assertJsonPath('code', self::CODE) : $reponse->assertOk();

        $this->assertSame(
            $supprime ? [BookingStatus::Pending, CounterOfferStatus::Pending, 100_000.0] : [BookingStatus::Confirmed, CounterOfferStatus::Accepted, 90_000.0],
            [$offre->fresh()->status, $contreOffre->fresh()->status, (float) $offre->fresh()->total_amount],
        );
        if ($supprime) {
            $this->par($this->client, "/api/bookings/{$offre->id}/counter-offers/{$contreOffre->id}/decline")->assertOk();
        }
    }

    #[DataProvider('bien')]
    public function test_ac2_le_client_ne_cree_ni_n_ouvre_de_paiement(bool $supprime): void
    {
        $wave = $this->wave();
        [$neuve, $commencee] = [$this->demande(), $this->demande()];
        // TCK-3468 — la ligne du client, ouverte avant que l'acompte n'attende l'acceptation, suit son cours.
        $acompte = $this->ligneDuClient($commencee);
        $this->supprimer($supprime);

        $this->assertFalse($this->fiche($this->client, $neuve)['abilities']['pay']);
        $creation = $this->par($this->client, "/api/bookings/{$neuve->id}/payments", ['status' => 'pending']);
        $ouverture = $this->par($this->client, "/api/booking-payments/{$acompte->id}/initiate", ['provider' => 'wave']);
        $creation->assertStatus(422)->assertJsonPath('code', $supprime ? self::CODE : 'booking_payment.booking_not_confirmed');
        if ($supprime) {
            $ouverture->assertStatus(422)->assertJsonPath('code', self::CODE);
        } else {
            $ouverture->assertOk();
        }

        $this->assertSame(0, BookingPayment::query()->where('booking_id', $neuve->id)->count());
        $this->assertCount($supprime ? 0 : 1, $wave->checkouts);
    }

    public function test_ac3_le_paiement_deja_ouvert_s_encaisse(): void
    {
        $wave = $this->wave();
        $acompte = $this->ligneDuClient($this->demande());
        $this->par($this->client, "/api/booking-payments/{$acompte->id}/initiate", ['provider' => 'wave'])->assertOk();
        $this->supprimer(true);
        $wave->reglerALaVerification();

        $this->par($this->client, "/api/booking-payments/{$acompte->id}/verify")->assertOk();

        $this->assertSame(PaymentStatus::Paid, $acompte->fresh()->status);
    }

    #[DataProvider('bien')]
    public function test_ac4_la_liste_du_client_dit_que_le_bien_est_supprime(bool $supprime): void
    {
        $this->demande();
        $this->supprimer($supprime);
        Sanctum::actingAs($this->client);

        $ligne = $this->getJson('/api/bookings?include=property&fields[bookings]=id,property_id,status&fields[properties]=id,title')->assertOk()->json('data.0');

        $this->assertSame($supprime, $ligne['property_deleted']);
    }

    private function ligneDuClient(Booking $demande): BookingPayment
    {
        $ligne = $this->paidDeposit($demande, 30_000, PaymentStatus::Pending);
        $ligne->update(['collector_id' => $this->client->id]);

        return $ligne;
    }

    private function wave(): FakeWave
    {
        Integration::factory()->create([
            'agency_id' => $this->agency->id, 'provider' => 'wave', 'is_active' => true,
            'credentials' => ['api_key' => 'wave_test_key', 'webhook_secret' => 'wave_secret'],
        ]);

        return FakeWave::install();
    }
}
