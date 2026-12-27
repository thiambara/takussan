<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\Currency;
use App\Models\Enums\RentPeriod;
use App\Models\Enums\SettingScope;
use App\Models\Guarantor;
use App\Models\Lease;
use App\Models\Property;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * TCK-2894 (ADR-0110 § 10) — le bail créé depuis une candidature reprend, quand la requête ne les
 * envoie pas, le montant de la candidature (le loyer du bien à sa création, pas son loyer actuel),
 * sa caution, sa durée (la date de fin) et ses garants. Ce que la requête envoie l'emporte, et la
 * reprise d'un garant suit la règle du garant nommé (lisible par le créateur, de l'agence du bien).
 */
class LeaseFromBookingTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private User $agent;

    private User $bailleur;

    private Customer $customer;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-11-15 10:00:00');

        $this->agency = Agency::factory()->create();
        $this->agent = User::factory()->withAgentProfile($this->agency)->create();
        $this->bailleur = User::factory()->withOwnerProfile($this->agency)->create();
        $this->customer = Customer::factory()->create([
            'agency_id' => $this->agency->id,
            'user_id' => User::factory()->create()->id,
            'added_by_id' => $this->bailleur->id,
        ]);
        $this->bien = Property::factory()->published()->create([
            'agency_id' => $this->agency->id, 'user_id' => $this->bailleur->id, 'currency' => Currency::XOF,
            'contract_type' => ContractType::Rent, 'rent_period' => RentPeriod::Monthly,
            'price' => '300000', 'deposit_months' => 2,
        ]);
    }

    /** Une candidature saisie par l'agent quand le bien est à 300 000 F, avec un garant ; puis le bien passe à 320 000 F. */
    private function candidatureAvecGarant(): Booking
    {
        Sanctum::actingAs($this->agent);
        $id = $this->postJson('/api/bookings', [
            'kind' => 'application', 'property_id' => $this->bien->id,
            'customer_id' => $this->customer->id, 'start_date' => '2026-12-01', 'term_months' => 24,
        ])->assertCreated()->json('data.id');
        $this->postJson("/api/bookings/{$id}/guarantors", [
            'first_name' => 'Ibrahima', 'last_name' => 'Dieng', 'relationship_to_tenant' => 'son frère',
        ])->assertCreated();

        $this->bien->update(['price' => '320000', 'deposit_months' => 3]);

        return Booking::query()->findOrFail($id);
    }

    /** @param  array<string, mixed>  $extra */
    private function bail(Booking $booking, array $extra = []): Lease
    {
        $id = $this->postJson('/api/leases', $extra + $this->corps($booking))->assertCreated()->json('data.id');

        return Lease::query()->with('guarantors')->findOrFail($id);
    }

    /** @return array<string, mixed> */
    private function corps(Booking $booking): array
    {
        return [
            'property_id' => $this->bien->id,
            'tenant_id' => $this->customer->id,
            'booking_id' => $booking->id,
            'type' => 'residential_rent',
            'start_date' => '2026-12-01',
        ];
    }

    public function test_ac3_le_bail_reprend_le_loyer_la_caution_la_duree_et_le_garant_de_la_candidature(): void
    {
        $booking = $this->candidatureAvecGarant();
        $garant = $booking->guarantors()->sole();
        $this->assertSame('600000.00', (string) $booking->security_deposit_amount);

        Sanctum::actingAs($this->agent);
        $lease = $this->bail($booking);

        $this->assertSame('300000.00', (string) $lease->monthly_rent);
        $this->assertSame('600000.00', (string) $lease->deposit_amount);
        $this->assertSame('2028-11-30', $lease->end_date->toDateString());
        $this->assertSame([$garant->id], $lease->guarantors->pluck('id')->all());
    }

    /**
     * TCK-3628 (P304.01) — le panneau « Nouveau bail » de la candidature, envoyé sans rien changer : il renvoie les termes
     * que `GET /api/leases/defaults` propose, et le bail naît avec eux. Avant, il les taisait, et le bail n'en avait aucun.
     */
    public function test_le_panneau_envoye_sans_rien_changer_donne_les_termes_du_bien_et_de_l_agence(): void
    {
        $this->bien->update(['monthly_charges' => 25_000]);
        foreach (['lease.late_fee_percent' => 5, 'lease.late_fee_grace_days' => 6, 'lease.early_termination_penalty_months' => 4] as $cle => $valeur) {
            Setting::query()->create(['key' => $cle, 'value' => ['value' => $valeur], 'scope' => SettingScope::Agency, 'scope_id' => $this->agency->id]);
        }
        $booking = $this->candidatureAvecGarant();

        Sanctum::actingAs($this->agent);
        $defauts = $this->getJson("/api/leases/defaults?property_id={$this->bien->id}")->assertOk()->json('data');
        $termes = collect(['monthly_charges', 'payment_day', 'late_fee_percent', 'late_fee_grace_days', 'early_termination_penalty_months', 'notice_period_days'])
            ->mapWithKeys(fn (string $cle) => [$cle => $defauts[$cle]['value']])->all();
        $lease = $this->bail($booking, $termes + ['end_date' => '2028-11-30', 'monthly_rent' => 300_000, 'deposit_amount' => 600_000, 'currency' => 'XOF']);

        $this->assertEquals([25_000, 1, 5, 6, 4, 30], [
            $lease->monthly_charges, $lease->payment_day, $lease->late_fee_percent, $lease->late_fee_grace_days,
            $lease->early_termination_penalty_months, $lease->notice_period_days,
        ]);
        $this->assertSame('300000.00', (string) $lease->monthly_rent);
    }

    public function test_ce_que_la_requete_envoie_l_emporte_sur_la_reprise(): void
    {
        $booking = $this->candidatureAvecGarant();
        $autre = Guarantor::factory()->create(['agency_id' => $this->agency->id, 'added_by_id' => $this->agent->id]);

        Sanctum::actingAs($this->agent);
        $lease = $this->bail($booking, [
            'monthly_rent' => 310000,
            'deposit_amount' => 0,
            'end_date' => '2027-11-30',
            'guarantor_id' => $autre->id,
        ]);

        $this->assertSame('310000.00', (string) $lease->monthly_rent);
        $this->assertSame('0.00', (string) $lease->deposit_amount);
        $this->assertSame('2027-11-30', $lease->end_date->toDateString());
        // Un garant nommé : les garants de la candidature ne sont pas rattachés.
        $this->assertSame([], $lease->guarantors->pluck('id')->all());
        $this->assertSame($autre->id, (int) $lease->guarantor_id);
    }

    /** Une caution envoyée nulle n'est pas remplacée ; un loyer envoyé nul ne l'est pas non plus, et se refuse (TCK-3622). */
    public function test_un_loyer_ou_une_caution_envoyes_nuls_ne_sont_pas_remplaces(): void
    {
        $booking = $this->candidatureAvecGarant();

        Sanctum::actingAs($this->agent);
        $this->postJson('/api/leases', $this->corps($booking) + ['monthly_rent' => null])->assertUnprocessable()->assertJsonValidationErrors('monthly_rent');
        $this->assertNull($this->bail($booking, ['deposit_amount' => null])->deposit_amount);
    }

    /**
     * P304.07 (TCK-3622) — sans montant, la candidature ne donne pas de loyer, et celui du bien ne prend pas sa place :
     * le refus nomme le champ. Avec un montant, le bail naît.
     */
    public function test_une_candidature_sans_montant_demande_le_loyer(): void
    {
        $booking = $this->candidatureAvecGarant();
        $booking->forceFill(['total_amount' => 0])->save();

        Sanctum::actingAs($this->agent);
        $this->postJson('/api/leases', $this->corps($booking))->assertUnprocessable()
            ->assertExactJson(['message' => __('errors.lease.rent_required'), 'errors' => ['monthly_rent' => [__('errors.lease.rent_required')]]]);
        $this->assertSame(0, Lease::query()->count());

        $booking->forceFill(['total_amount' => 300_000])->save();
        $this->assertSame('300000.00', (string) $this->bail($booking)->monthly_rent);
    }

    /**
     * TCK-3620, TCK-3622 — le prix d'une vente négociée par une offre ne se devine pas sur l'annonce : tant que l'offre n'est pas
     * acceptée, il se demande. TCK-4089 — acceptée, son prix est convenu : le contrat le reprend.
     */
    public function test_une_vente_tiree_d_une_offre_ne_prend_jamais_le_prix_de_l_annonce(): void
    {
        $this->bien->update(['contract_type' => ContractType::Sale, 'rent_period' => null, 'price' => '45000000']);
        $offre = Booking::factory()->create([
            'property_id' => $this->bien->id, 'agency_id' => $this->agency->id, 'customer_id' => $this->customer->id,
            'kind' => BookingKind::Offer, 'status' => BookingStatus::Pending, 'total_amount' => 42_000_000,
        ]);

        Sanctum::actingAs($this->agent);
        $this->postJson('/api/leases', ['type' => 'sale'] + $this->corps($offre))->assertUnprocessable()->assertJsonValidationErrors('sale_price');
        $this->assertSame('42000000.00', (string) $this->bail($offre, ['type' => 'sale', 'sale_price' => 42_000_000])->sale_price);

        $offre->forceFill(['status' => BookingStatus::Confirmed])->save();
        $this->assertSame('42000000.00', (string) $this->bail($offre, ['type' => 'sale'])->sale_price);
    }

    public function test_le_bailleur_ne_rattache_pas_un_garant_qu_il_ne_lit_pas(): void
    {
        $booking = $this->candidatureAvecGarant();
        $garant = $booking->guarantors()->sole();
        $this->assertFalse($this->bailleur->can('view', $garant));

        Sanctum::actingAs($this->bailleur);
        $lease = $this->bail($booking);

        $this->assertSame('300000.00', (string) $lease->monthly_rent);
        $this->assertSame([], $lease->guarantors->pluck('id')->all());
    }

    /** TCK-3620 — ni son montant, ni sa fin : le bail prend le loyer et la caution du bien, comme un bail sans réservation. */
    public function test_un_sejour_ne_donne_ni_son_montant_ni_sa_fin(): void
    {
        $sejour = Booking::factory()->create([
            'property_id' => $this->bien->id, 'agency_id' => $this->agency->id, 'customer_id' => $this->customer->id,
            'kind' => BookingKind::Stay, 'status' => BookingStatus::Confirmed, 'total_amount' => 45000,
        ]);

        Sanctum::actingAs($this->agent);
        $lease = $this->bail($sejour);

        $this->assertSame('300000.00', (string) $lease->monthly_rent);
        $this->assertSame('600000.00', (string) $lease->deposit_amount);
        $this->assertNull($lease->end_date);
    }
}
