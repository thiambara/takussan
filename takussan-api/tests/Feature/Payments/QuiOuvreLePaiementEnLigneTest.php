<?php

namespace Tests\Feature\Payments;

use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\Invoice;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\Support\FakeWave;
use Tests\TestCase;

/**
 * Qui ouvre un paiement en ligne (`POST /api/{type}/{id}/initiate`) : le payeur, et lui seul. L'aptitude
 * servie avec la fiche (`abilities.pay`, ADR-0139) égale le verdict de la route, lecteur par lecteur et
 * statut par statut ; `providers`, que lit le sélecteur, suit la même règle.
 *
 * TCK-3203 (P257.08) : l'acompte d'une réservation. TCK-3205 (P257.07) : une facture.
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

    /* ─────────────────────────── La facture (TCK-3205, P257.07) ─────────────────────────── */

    private function facture(InvoiceStatus $statut = InvoiceStatus::Sent): Invoice
    {
        return Invoice::factory()->create([
            'agency_id' => $this->agency->id,
            'issued_by_id' => $this->agent->id,
            'customer_id' => Customer::factory()->create(['agency_id' => $this->agency->id, 'user_id' => $this->client->id])->id,
            'status' => $statut,
        ]);
    }

    public function test_seul_le_client_facture_ouvre_le_paiement_de_sa_facture(): void
    {
        $autreClient = User::factory()->create();
        Customer::factory()->create(['agency_id' => $this->agency->id, 'user_id' => $autreClient->id]);

        foreach ([...$this->lecteurs(), 'autre client' => $autreClient] as $qui => $lecteur) {
            foreach (InvoiceStatus::cases() as $statut) {
                $facture = $this->facture($statut);
                $attendu = $qui === 'client' && in_array($statut, [InvoiceStatus::Sent, InvoiceStatus::Overdue], true);
                Sanctum::actingAs($lecteur);

                $fiche = $this->getJson("/api/invoices/{$facture->id}");
                $lit = ! in_array($qui, ['bailleur', 'autre client'], true);
                $fiche->assertStatus($lit ? 200 : 403);
                $this->assertSame($attendu, $lit && $fiche->json('data.abilities.pay'), "{$qui}, {$statut->value} : l'aptitude");

                $this->getJson("/api/invoices/{$facture->id}/providers")->assertStatus($qui === 'client' ? 200 : 403);
                $ouvert = $this->postJson("/api/invoices/{$facture->id}/initiate", ['provider' => 'wave']);
                $this->assertSame($attendu, $ouvert->isOk(), "{$qui}, {$statut->value} : la route rend {$ouvert->status()}");
                if ($qui !== 'client') {
                    $ouvert->assertForbidden();
                }
            }
        }
    }

    /** La page de retour du fournisseur vérifie le paiement au nom de celui qui l'a ouvert. */
    public function test_le_client_facture_verifie_le_paiement_qu_il_a_ouvert(): void
    {
        $facture = $this->facture();
        Sanctum::actingAs($this->client);
        $this->postJson("/api/invoices/{$facture->id}/initiate", ['provider' => 'wave'])->assertOk();

        $this->verifier($facture)->assertOk()->assertJsonPath('data.status', InvoiceStatus::Sent->value);

        Sanctum::actingAs($this->agent);
        $this->verifier($facture)->assertOk();
        Sanctum::actingAs($this->landlord);
        $this->verifier($facture)->assertForbidden();
    }

    private function verifier(Invoice $facture): TestResponse
    {
        return $this->json(Route::getRoutes()->getByName('payments.gateway.verify')->methods()[0], "/api/invoices/{$facture->id}/verify");
    }

    /** Le personnel garde l'enregistrement du paiement reçu. */
    public function test_le_personnel_marque_toujours_la_facture_payee(): void
    {
        $facture = $this->facture();
        Sanctum::actingAs($this->agencyAdmin($this->agency));

        $this->getJson("/api/invoices/{$facture->id}")->assertOk()->assertJsonPath('data.abilities.mark_paid', true);
        $this->postJson("/api/invoices/{$facture->id}/mark-paid")->assertOk();
    }

    /** L'espace du client liste ses factures émises, et elles seules (`FacturesDuClient`). */
    public function test_le_client_liste_ses_factures_emises(): void
    {
        $emise = $this->facture();
        $payee = $this->facture(InvoiceStatus::Paid);
        $this->facture(InvoiceStatus::Draft);
        Invoice::factory()->sent()->create(['agency_id' => $this->agency->id]);
        Sanctum::actingAs($this->client);

        $ids = $this->getJson('/api/invoices?filter[status]=sent,overdue,paid,cancelled&fields[invoices]=id,reference_number,status,issue_date,due_date,total_amount,currency&sort=-created_at')
            ->assertOk()->json('data.*.id');
        $this->assertEqualsCanonicalizing([$emise->id, $payee->id], $ids);
    }
}
