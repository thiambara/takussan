<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Dashboard\PortfolioMetrics;
use App\Services\Dashboard\PortfolioScope;
use App\Services\Owners\OwnerDeparture;
use App\Services\Payout\OwnerStatementService;
use App\Services\Payout\PayoutClawbacks;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3982 (P342.01 ; ADR-0036, amendement du 2026-12-26, point 3) — l'argent d'un bien gardé par l'agence dont le
 * titulaire est aussi bailleur : il se reverse selon la règle du personnel, et n'entre pas dans son relevé de bailleur.
 */
class PiecesDUnBienGardeTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $double;

    private User $admin;

    private Lease $aLui;

    private Lease $garde;

    private LeasePayment $sonLoyer;

    private LeasePayment $loyerGarde;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-10-05 10:00:00');
        $this->agency = $this->moneyAgency();
        $this->double = $this->agencyAgentAndOwner($this->agency);
        $this->admin = $this->agencyAdmin($this->agency);
        $this->aLui = $this->leaseOf($this->agency, $this->double);
        $this->garde = $this->leaseOf($this->agency, $this->double);
        $this->garde->update(['held_by_agency' => true]);
        $this->garde->property->update(['held_by_agency' => true]);
        $this->sonLoyer = $this->leasePayment($this->aLui, 200_000);
        $this->loyerGarde = $this->leasePayment($this->garde, 100_000);
    }

    /** @param  list<int>  $ids */
    private function reverser(array $ids, array $plus = []): TestResponse
    {
        return $this->actingAsApi($this->admin)->postJson('/api/payouts', [
            'landlord_id' => $this->double->id, 'lease_payment_ids' => $ids, ...$plus,
        ]);
    }

    private function verse(int $payoutId): Payout
    {
        $payout = Payout::query()->findOrFail($payoutId);
        $payout->forceFill(['status' => PayoutStatus::Completed, 'processed_at' => '2026-09-20 10:00:00'])->save();

        return $payout;
    }

    /** @return array<string, mixed> */
    private function releve(?User $de = null): array
    {
        return app(OwnerStatementService::class)->statement($this->agency, $de ?? $this->double, '2026-09');
    }

    private function sejour(Property $bien, float $montant): BookingPayment
    {
        return BookingPayment::factory()->create([
            'booking_id' => Booking::factory()->create(['property_id' => $bien->id, 'agency_id' => $this->agency->id])->id,
            'payment_type' => BookingPaymentType::Advance, 'status' => PaymentStatus::Paid,
            'amount' => $montant, 'paid_at' => '2026-09-11 10:00:00',
        ]);
    }

    public function test_le_releve_du_bailleur_ne_porte_que_ses_biens(): void
    {
        $this->sejour($this->garde->property, 50_000);
        $releve = $this->releve();

        $this->assertSame(200_000.0, $releve['totals']['gross']);
        $this->assertSame(180_000.0, $releve['balance']['remaining_to_pay']);
        $this->assertSame([$this->aLui->property_id], array_column($releve['properties'], 'property_id'));
    }

    /** Un reversement mêle ses pièces et celles de l'agence : le versé du relevé ne compte que les siennes, le solde est nul. */
    public function test_le_verse_du_releve_retranche_la_part_gardee(): void
    {
        $sejour = $this->sejour($this->garde->property, 50_000);
        $this->loyerGarde->update(['late_fee_amount' => 10_000, 'late_fee_paid_at' => '2026-09-15 10:00:00']);
        $id = $this->reverser([$this->sonLoyer->id, $this->loyerGarde->id], [
            'booking_payment_ids' => [$sejour->id],
            'late_fee_lease_payment_ids' => [$this->loyerGarde->id],
        ])->assertCreated()->json('data.id');
        $payout = $this->verse($id);
        $this->assertSame(180_000.0 + 90_000 + 9_000 + 46_000, (float) $payout->net_amount);

        $releve = $this->releve();
        $this->assertSame(180_000.0, $releve['totals']['paid_out']);
        $this->assertSame(0.0, $releve['balance']['remaining_to_pay']);

        $mois = CarbonImmutable::parse('2026-09-01');
        $verse = app(PortfolioMetrics::class)->netPaidOutByMonth(PortfolioScope::landlord((int) $this->double->id), $mois, $mois);
        $this->assertSame(180_000.0, $verse['XOF']['2026-09']);

        // Le bien passe ensuite à un bailleur : la pièce de séjour déjà versée reste hors du versé du double.
        $this->garde->property->update(['user_id' => $this->landlordOf($this->agency)->id, 'held_by_agency' => false]);
        $this->assertSame(0.0, $this->releve()['balance']['remaining_to_pay']);
    }

    public function test_un_reversement_entierement_garde_n_est_pas_un_versement_du_bailleur(): void
    {
        $payout = $this->verse($this->reverser([$this->loyerGarde->id])->assertCreated()->json('data.id'));

        $releve = $this->releve();
        $this->assertSame(0.0, $releve['totals']['paid_out']);
        $this->assertSame([], $releve['payouts']);
        $profil = OwnerProfile::query()->where('user_id', $this->double->id)->firstOrFail();
        $this->actingAsApi($this->admin)->getJson("/api/owners/{$profil->id}")->assertOk()->assertJsonPath('data.last_payout', null);

        Payout::query()->whereKey($payout->id)->toBase()->update(['status' => PayoutStatus::Pending->value, 'processed_at' => null]);
        $this->assertNull(app(OwnerStatementService::class)->nextPayout($this->agency, $this->double));
    }

    public function test_la_reprise_d_une_piece_gardee_n_est_pas_au_releve(): void
    {
        $this->verse($this->reverser([$this->sonLoyer->id, $this->loyerGarde->id])->assertCreated()->json('data.id'));
        app(PayoutClawbacks::class)->recordRefund($this->loyerGarde, 40_000, CarbonImmutable::parse('2026-09-25'));

        $releve = $this->releve();
        $this->assertSame(0.0, $releve['totals']['clawback']);
        $this->assertSame(0.0, $releve['balance']['remaining_to_pay']);

        app(PayoutClawbacks::class)->recordRefund($this->sonLoyer, 40_000, CarbonImmutable::parse('2026-09-25'));
        $this->assertSame(36_000.0, $this->releve()['totals']['clawback']);
    }

    /** ADR-0036, amendement du 2026-10-25 : un profil du personnel non actif ne confère rien, son profil de bailleur non plus. */
    public function test_les_pieces_gardees_attendent_un_titulaire_du_personnel_actif(): void
    {
        $lire = fn (): array => $this->actingAsApi($this->admin)->getJson('/api/payouts/preparation?'.http_build_query([
            'landlord_id' => $this->double->id, 'period_start' => '2026-09-01', 'period_end' => '2026-09-30',
        ]))->assertOk()->json('data.lines.lease_payments.*.id');
        $this->assertEqualsCanonicalizing([$this->sonLoyer->id, $this->loyerGarde->id], $lire());

        AgentProfile::query()->where('user_id', $this->double->id)->update(['status' => 'suspended']);
        app('auth')->forgetGuards();

        $this->assertSame([$this->sonLoyer->id], $lire());
        $this->reverser([$this->loyerGarde->id])->assertStatus(422)->assertJsonValidationErrors('lease_payment_ids');
        $this->reverser([$this->sonLoyer->id])->assertCreated();
    }

    public function test_un_titulaire_qui_n_a_jamais_ete_bailleur_garde_son_releve(): void
    {
        $agent = $this->agencyAgent($this->agency);
        foreach ([$this->garde, $this->garde->property] as $ligne) {
            $ligne->forceFill([$ligne instanceof Lease ? 'landlord_id' : 'user_id' => $agent->id])->save();
        }

        $this->assertSame(100_000.0, $this->releve($agent)['totals']['gross']);
    }

    /** Ce qu'il garde pour l'agence ne retient pas le bailleur qui part ; ses biens, si. */
    public function test_le_depart_du_bailleur_ne_compte_pas_ce_que_l_agence_garde(): void
    {
        $this->sejour($this->garde->property, 50_000);
        $this->reverser([$this->loyerGarde->id])->assertCreated();
        $profil = OwnerProfile::query()->where('user_id', $this->double->id)->firstOrFail();
        $inventaire = fn (): array => app(OwnerDeparture::class)->inventory($profil)['blocking'];

        $this->assertSame(['properties' => 1, 'leases' => 1, 'positive_balance' => 1, 'upcoming_payouts' => 0, 'unpaid_out_pieces' => 1], $inventaire());

        $this->aLui->property->update(['held_by_agency' => true]);
        $this->aLui->update(['held_by_agency' => true]);
        $this->assertTrue(OwnerDeparture::estVide($inventaire()));
    }

    public function test_l_avis_de_releve_ne_part_pas_pour_un_bien_garde(): void
    {
        $this->sonLoyer->delete();
        $this->artisan('payouts:send-owner-statements', ['--period' => '2026-09'])->assertSuccessful();
        $this->assertDatabaseMissing('app_notifications', ['user_id' => $this->double->id]);
    }
}
