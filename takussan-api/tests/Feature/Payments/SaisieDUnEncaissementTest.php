<?php

namespace Tests\Feature\Payments;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use App\Services\Payout\OwnerStatementService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/** P349.08 (TCK-4019) — ce que l'agence saisit d'un encaissement : qui, quand, et une référence déjà vue. */
class SaisieDUnEncaissementTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agence = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agence);
    }

    private function loyer(?Agency $agence = null, array $champs = []): LeasePayment
    {
        $agence ??= $this->agence;
        $bien = Property::factory()->create(['agency_id' => $agence->id, 'user_id' => User::factory()]);
        $bail = Lease::factory()->create([
            'agency_id' => $agence->id, 'property_id' => $bien->id, 'landlord_id' => $bien->user_id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $agence->id])->id, 'status' => LeaseStatus::Active,
        ]);

        return LeasePayment::factory()->create([
            'lease_id' => $bail->id, 'payment_type' => LeasePaymentType::Rent, 'status' => PaymentStatus::Pending, 'paid_at' => null,
            'collector_id' => null, 'transaction_id' => null, 'amount' => 200_000, ...$champs,
        ]);
    }

    private function sejour(): Booking
    {
        return Booking::factory()->create([
            'agency_id' => $this->agence->id, 'status' => BookingStatus::Confirmed, 'total_amount' => 200_000,
            'property_id' => Property::factory()->create(['agency_id' => $this->agence->id, 'user_id' => User::factory()])->id,
            'customer_id' => Customer::factory()->create(['agency_id' => $this->agence->id])->id,
        ]);
    }

    public function test_le_loyer_regle_garde_la_personne_qui_l_a_saisi(): void
    {
        $loyer = $this->loyer();
        $agent = $this->agencyAgent($this->agence);

        $this->actingAsApi($agent)->postJson("/api/lease-payments/{$loyer->id}/mark-paid", ['payment_method' => 'cash'])
            ->assertOk()
            ->assertJsonPath('data.collector_id', $agent->id);

        $this->assertSame($agent->id, $loyer->fresh()->collector_id);
    }

    /** La feuille envoie désormais la date : un acompte reçu le mois passé entre au relevé de ce mois, pas du mois courant. */
    public function test_un_acompte_date_du_mois_passe_compte_dans_ce_mois(): void
    {
        $this->travelTo('2026-12-10 10:00:00');
        $sejour = $this->sejour();
        $this->actingAsApi($this->admin)
            ->postJson("/api/bookings/{$sejour->id}/payments", ['amount' => 50_000, 'payment_type' => 'deposit', 'paid_at' => '2026-11-20'])
            ->assertCreated();

        $bailleur = User::query()->findOrFail($sejour->property->user_id);
        $brut = fn (string $mois): float => (float) app(OwnerStatementService::class)->statement($this->agence, $bailleur, $mois)['totals']['gross'];
        $this->assertSame([50_000.0, 0.0], [$brut('2026-11'), $brut('2026-12')]);
    }

    public function test_une_reference_deja_utilisee_dans_l_agence_est_signalee_et_acceptee(): void
    {
        [$premier, $second] = [$this->loyer(), $this->loyer()];
        $sejour = $this->sejour();
        $this->actingAsApi($this->admin);
        $lire = fn () => $this->getJson("/api/leases/{$second->lease_id}/payment-reference?transaction_id=VIR-1")->assertOk()->json('data.already_used');
        $this->assertFalse($lire());

        $this->postJson("/api/lease-payments/{$premier->id}/mark-paid", ['transaction_id' => 'VIR-1'])->assertOk();
        $this->assertTrue($lire());
        $this->getJson("/api/bookings/{$sejour->id}/payment-reference?transaction_id=VIR-1")->assertOk()->assertJsonPath('data.already_used', true);
        $this->postJson("/api/lease-payments/{$second->id}/mark-paid", ['transaction_id' => 'VIR-1'])->assertOk();

        // Un acompte la fait connaître aussi ; une ligne annulée ne compte plus.
        BookingPayment::factory()->create(['booking_id' => $sejour->id, 'transaction_id' => 'WV-7', 'status' => PaymentStatus::Paid]);
        BookingPayment::factory()->create(['booking_id' => $sejour->id, 'transaction_id' => 'WV-8', 'status' => PaymentStatus::Cancelled]);
        $this->getJson("/api/leases/{$second->lease_id}/payment-reference?transaction_id=WV-7")->assertJsonPath('data.already_used', true);
        $this->getJson("/api/leases/{$second->lease_id}/payment-reference?transaction_id=WV-8")->assertJsonPath('data.already_used', false);
    }

    public function test_la_reference_d_une_autre_agence_n_est_pas_signalee_ni_lisible(): void
    {
        $ailleurs = Agency::factory()->create();
        $this->loyer($ailleurs, ['transaction_id' => 'VIR-1', 'status' => PaymentStatus::Paid, 'paid_at' => now()]);
        $ici = $this->loyer();

        $this->actingAsApi($this->admin)->getJson("/api/leases/{$ici->lease_id}/payment-reference?transaction_id=VIR-1")
            ->assertOk()->assertJsonPath('data.already_used', false);
        $this->actingAsApi($this->agencyAdmin($ailleurs))->getJson("/api/leases/{$ici->lease_id}/payment-reference")->assertForbidden();
        $this->getJson("/api/bookings/{$this->sejour()->id}/payment-reference?transaction_id=VIR-1")->assertForbidden();
    }
}
