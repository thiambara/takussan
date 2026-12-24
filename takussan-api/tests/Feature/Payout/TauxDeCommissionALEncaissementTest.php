<?php

namespace Tests\Feature\Payout;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * Le taux de commission de l'agence se fige sur la pièce à l'encaissement (ADR-0039, amendement du
 * 2026-12-24, point 1 ; P283.02, TCK-3483) : le changer ne touche que ce qui s'encaisse ensuite.
 */
class TauxDeCommissionALEncaissementTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $landlord;

    private Lease $lease;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agency = $this->moneyAgency(['commission_rate' => 8]);
        $this->landlord = $this->landlordOf($this->agency);
        $this->lease = $this->leaseOf($this->agency, $this->landlord, null);
        Sanctum::actingAs($this->agencyAgent($this->agency));
    }

    private function preparation(): array
    {
        return $this->getJson("/api/payouts/preparation?landlord_id={$this->landlord->id}&period_start=2026-09-01&period_end=2026-09-30")
            ->assertOk()->json('data');
    }

    /** @return array<int, float> */
    private function taux(array $data, string $lignes = 'lease_payments'): array
    {
        return array_map(floatval(...), array_column($data['lines'][$lignes], 'commission_rate', 'id'));
    }

    public function test_un_loyer_garde_le_taux_de_son_encaissement_et_le_suivant_prend_le_nouveau(): void
    {
        $avant = $this->leasePayment($this->lease, 300_000);
        $enAttente = $this->leasePayment($this->lease, 100_000, LeasePaymentType::Rent, null, PaymentStatus::Pending);
        $this->agency->update(['commission_rate' => 12]);
        $enAttente->forceFill(['status' => PaymentStatus::Paid, 'paid_at' => '2026-09-20 10:00:00'])->save();

        $prep = $this->preparation();
        $this->assertSame([$avant->id => 8.0, $enAttente->id => 12.0], collect($this->taux($prep))->sortKeys()->all());
        $this->assertEquals(364_000, $prep['totals']['net']);

        $this->assertEquals(364_000, $this->getJson('/api/owner-statements?period=2026-09&landlord_id='.$this->landlord->id)
            ->assertOk()->json('data.totals.net'));
        $this->postJson('/api/payouts', [
            'landlord_id' => $this->landlord->id, 'lease_payment_ids' => [$avant->id, $enAttente->id],
        ])->assertCreated()->assertJsonPath('data.net_amount', 364_000);
    }

    public function test_une_ecriture_ulterieure_ne_change_pas_le_taux_fige(): void
    {
        $loyer = $this->leasePayment($this->lease, 300_000);
        $this->agency->update(['commission_rate' => 12]);
        $loyer->refresh()->forceFill(['notes' => 'reçu remis'])->save();

        $this->assertSame([$loyer->id => 8.0], $this->taux($this->preparation()));
    }

    public function test_un_acompte_de_sejour_garde_le_taux_de_son_encaissement(): void
    {
        $sejour = Booking::factory()->create(['property_id' => $this->lease->property_id, 'agency_id' => $this->agency->id]);
        $acompte = BookingPayment::factory()->create([
            'booking_id' => $sejour->id, 'amount' => 50_000, 'payment_type' => BookingPaymentType::Advance,
            'status' => PaymentStatus::Paid, 'paid_at' => '2026-09-15 10:00:00',
        ]);
        $this->agency->update(['commission_rate' => 12]);

        $this->assertSame([$acompte->id => 8.0], $this->taux($this->preparation(), 'booking_payments'));
    }

    /** La pénalité a sa propre date de règlement : son taux est celui de ce jour-là, pas celui du loyer. */
    public function test_une_penalite_prend_le_taux_du_jour_de_son_reglement(): void
    {
        $loyer = $this->leasePayment($this->lease, 300_000);
        $loyer->forceFill(['late_fee_amount' => 10_000, 'late_fee_applied_at' => '2026-09-08'])->save();
        $this->agency->update(['commission_rate' => 12]);
        $loyer->refresh()->forceFill(['late_fee_paid_at' => '2026-09-12 10:00:00'])->save();
        $this->agency->update(['commission_rate' => 20]);

        $prep = $this->preparation();
        $this->assertSame([$loyer->id => 8.0], $this->taux($prep));
        $this->assertSame([$loyer->id => 12.0], $this->taux($prep, 'late_fees'));
    }

    public function test_le_taux_du_bail_garde_sa_priorite(): void
    {
        $loyer = $this->leasePayment($this->lease, 300_000);
        $this->lease->forceFill(['commission_rate' => 10])->save();

        $this->assertSame([$loyer->id => 10.0], $this->taux($this->preparation()));
    }

    /** Encaissée avant la livraison : aucune reprise de données, la pièce suit le taux du jour. */
    public function test_une_piece_sans_taux_fige_suit_le_taux_du_jour(): void
    {
        $loyer = $this->leasePayment($this->lease, 300_000);
        DB::table('lease_payments')->where('id', $loyer->id)->update(['agency_commission_rate_at_payment' => null]);
        $this->agency->update(['commission_rate' => 12]);
        $loyer->refresh()->forceFill(['notes' => 'relu'])->save();

        $this->assertSame([$loyer->id => 12.0], $this->taux($this->preparation()));
    }

    /** « Laissé vide, ce taux vaut 0 %. » : un encaissement sans taux réglé garde 0 %, comme tout autre taux. */
    public function test_une_agence_sans_taux_fige_zero(): void
    {
        $this->agency->update(['commission_rate' => null]);
        $loyer = $this->leasePayment($this->lease, 300_000);
        $this->agency->update(['commission_rate' => 12]);

        $this->assertSame([$loyer->id => 0.0], $this->taux($this->preparation()));
    }

    /** L'export du droit d'accès masque au locataire la commission de son bail : le taux figé aussi. */
    public function test_le_taux_fige_ne_sort_pas_avec_la_piece(): void
    {
        $loyer = LeasePayment::query()->findOrFail($this->leasePayment($this->lease, 300_000)->id);

        $this->assertArrayNotHasKey('agency_commission_rate_at_payment', $loyer->toArray());
        $this->assertArrayNotHasKey('late_fee_commission_rate_at_payment', $loyer->toArray());
        $this->assertArrayNotHasKey('agency_commission_rate_at_payment', (new BookingPayment)->forceFill(['agency_commission_rate_at_payment' => 8])->toArray());
    }
}
