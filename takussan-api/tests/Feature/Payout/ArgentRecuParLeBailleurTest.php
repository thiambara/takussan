<?php

namespace Tests\Feature\Payout;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\User;
use App\Services\Payout\PiecesNonReversees;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P351.01 à P351.03 (TCK-4051 ; ADR-0159, points 1 à 5) — l'argent que le bailleur reçoit lui-même n'est pas chez l'agence :
 * elle ne le lui reverse pas, retient sa commission au versement suivant, et ne rend ni caution ni acompte à sa place.
 */
class ArgentRecuParLeBailleurTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    private User $agent;

    private User $bailleur;

    private Lease $bail;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-12-10 10:00:00');
        $this->agence = $this->moneyAgency();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->agent = $this->agencyAgent($this->agence);
        $this->bailleur = $this->landlordOf($this->agence);
        $this->bail = $this->leaseOf($this->agence, $this->bailleur, 10);
        $this->bail->forceFill(['deposit_amount' => 400_000])->save();
    }

    private function du(float $montant = 200_000, LeasePaymentType $type = LeasePaymentType::Rent, array $champs = []): LeasePayment
    {
        return LeasePayment::factory()->create([
            'lease_id' => $this->bail->id, 'payer_id' => $this->bail->tenant_id, 'collector_id' => null, 'payment_type' => $type,
            'status' => PaymentStatus::Pending, 'amount' => $montant, 'due_date' => '2026-12-05', 'period_start' => '2026-12-01',
            'period_end' => '2026-12-31', 'paid_at' => null, 'payment_method' => null, 'transaction_id' => null, ...$champs,
        ]);
    }

    private function regler(LeasePayment $ligne, User $par, string $suite = ''): void
    {
        $this->actingAsApi($par)->postJson("/api/lease-payments/{$ligne->id}{$suite}/mark-paid", ['payment_method' => 'cash'])->assertOk();
    }

    private function acompte(User $par, int $montant = 30_000, BookingPaymentType $type = BookingPaymentType::Deposit): BookingPayment
    {
        $reservation = Booking::factory()->create([
            'property_id' => $this->bail->property_id, 'agency_id' => $this->agence->id, 'created_by_id' => $this->agent->id,
            'customer_id' => Customer::factory()->create(['agency_id' => $this->agence->id])->id, 'currency' => 'XOF',
            'total_amount' => 100_000, 'status' => BookingStatus::Confirmed, 'confirmed_at' => now(),
        ]);

        return BookingPayment::query()->findOrFail($this->actingAsApi($par)->postJson("/api/bookings/{$reservation->id}/payments", [
            'amount' => $montant, 'payment_type' => $type->value, 'payment_method' => 'cash', 'notes' => 'Ménage',
        ])->assertCreated()->json('data.id'));
    }

    /** @param  list<int>  $loyers  @param  list<int>  $acomptes */
    private function reverser(array $loyers, array $acomptes = []): TestResponse
    {
        return $this->actingAsApi($this->admin)->postJson('/api/payouts', array_filter([
            'landlord_id' => $this->bailleur->id, 'lease_payment_ids' => $loyers, 'booking_payment_ids' => $acomptes,
        ]));
    }

    private function verse(TestResponse $reversement): int
    {
        $id = (int) $reversement->assertCreated()->json('data.id');
        Payout::query()->whereKey($id)->update(['status' => 'completed', 'processed_at' => now()]);

        return $id;
    }

    /** @return array<string, mixed> */
    private function preparation(): array
    {
        return $this->actingAsApi($this->admin)->getJson("/api/payouts/preparation?landlord_id={$this->bailleur->id}&period_start=2026-12-01&period_end=2026-12-31")
            ->assertOk()->json('data');
    }

    /** @return array<string, mixed> */
    private function releve(string $mois = '2026-12'): array
    {
        return $this->actingAsApi($this->bailleur)->getJson("/api/owner-statements?landlord_id={$this->bailleur->id}&period={$mois}")->assertOk()->json('data');
    }

    public function test_un_loyer_recu_par_le_bailleur_ne_se_reverse_pas_et_sa_commission_se_retient_au_suivant(): void
    {
        $loyer = $this->du();
        $this->regler($loyer, $this->bailleur);

        $this->assertSame(PaymentStatus::Paid, $loyer->refresh()->status);
        $this->assertTrue($loyer->received_by_landlord);
        $reprise = DB::table('payout_clawbacks')->sole();
        $this->assertSame(['commission', 20_000, null], [$reprise->part, (int) $reprise->amount, $reprise->source_payout_id]);
        $this->reverser([$loyer->id])->assertStatus(422);
        $this->assertSame(0, Payout::query()->count());

        $releve = $this->releve();
        $this->assertSame([0, 0], [(int) $releve['totals']['gross'], (int) $releve['totals']['remaining_to_pay']]);
        $csv = $this->get("/api/owner-statements/csv?landlord_id={$this->bailleur->id}&period=2026-12")->assertOk()->streamedContent();
        $this->assertMatchesRegularExpression('/^landlord_commission;;;[^;]+;0;20000$/m', $csv);
        $this->assertMatchesRegularExpression('/^received_by_landlord;.*;200000;$/m', $csv);
        $this->get("/api/owner-statements/pdf?landlord_id={$this->bailleur->id}&period=2026-12")->assertOk();
        $this->assertSame([200_000, 20_000], [(int) $releve['lines']['received_by_landlord'][0]['amount'], (int) $releve['lines']['received_by_landlord'][0]['commission']]);
        $this->assertSame(0, app(PiecesNonReversees::class)->compte($this->bailleur, $this->agence->id, true));

        $parLAgence = $this->du(champs: ['period_start' => '2027-01-01', 'period_end' => '2027-01-31']);
        $this->regler($parLAgence, $this->agent);
        $this->assertFalse($parLAgence->refresh()->received_by_landlord);
        $this->reverser([$parLAgence->id])->assertCreated()
            ->assertJsonPath('data.clawback_amount', 20_000)->assertJsonPath('data.net_amount', 160_000);
    }

    public function test_par_un_agent_rien_ne_change(): void
    {
        $loyer = $this->du();
        $this->regler($loyer, $this->agent);

        $this->assertSame(0, DB::table('payout_clawbacks')->count());
        $this->assertSame([], $this->releve()['lines']['received_by_landlord']);
        $this->reverser([$loyer->id])->assertCreated()->assertJsonPath('data.net_amount', 180_000);
    }

    public function test_un_bailleur_membre_du_personnel_saisit_pour_l_agence(): void
    {
        $this->bail->forceFill(['landlord_id' => $this->admin->id])->save();
        $loyer = $this->du();
        $this->regler($loyer, $this->admin);

        $this->assertFalse($loyer->refresh()->received_by_landlord);
        $this->assertSame(0, DB::table('payout_clawbacks')->count());
    }

    public function test_la_penalite_et_l_acompte_suivent_la_meme_regle(): void
    {
        $loyer = $this->du(champs: ['late_fee_amount' => 10_000, 'late_fee_applied_at' => '2026-12-08']);
        $this->regler($loyer, $this->agent);
        $this->regler($loyer, $this->bailleur, '/late-fee');
        $this->assertTrue($loyer->refresh()->late_fee_received_by_landlord);
        $acompte = $this->acompte($this->bailleur);
        $this->assertTrue($acompte->received_by_landlord);

        $this->assertEquals(
            ['late_fee_commission' => 1_000, 'commission' => 2_400],
            DB::table('payout_clawbacks')->pluck('amount', 'part')->map(fn ($v) => (int) $v)->all(),
        );
        $this->reverser([], [$acompte->id])->assertStatus(422);
        $this->reverser([$loyer->id])->assertCreated()
            ->assertJsonPath('data.gross_amount', 200_000)->assertJsonPath('data.net_amount', 180_000 - 3_400);
    }

    public function test_la_preparation_dit_ce_que_le_bailleur_a_recu(): void
    {
        $this->regler($this->du(), $this->bailleur);
        $this->regler($this->du(50_000, LeasePaymentType::Charges), $this->agent);

        $ligne = $this->preparation();
        $this->assertSame(200_000, (int) $ligne['received_by_landlord'][0]['amount']);
        $this->assertSame(50_000, (int) $ligne['totals']['gross']);
    }

    public function test_annule_avant_retenue_la_commission_tombe_apres_elle_est_rendue(): void
    {
        $avant = $this->du();
        $this->regler($avant, $this->bailleur);
        $this->annuler($avant);
        $this->assertFalse($avant->refresh()->received_by_landlord);
        $this->assertSame(0, DB::table('payout_clawbacks')->count());

        $apres = $this->du();
        $this->regler($apres, $this->bailleur);
        $parLAgence = $this->du(100_000, LeasePaymentType::Charges);
        $this->regler($parLAgence, $this->agent);
        $this->verse($this->reverser([$parLAgence->id])->assertJsonPath('data.net_amount', 70_000));
        $this->annuler($apres);
        $this->assertSame(1, DB::table('payout_clawbacks')->count(), 'la part retenue reste écrite');

        $suivant = $this->du(100_000, LeasePaymentType::Charges);
        $this->regler($suivant, $this->agent);
        $this->reverser([$suivant->id])->assertCreated()
            ->assertJsonPath('data.credit_amount', 20_000)->assertJsonPath('data.net_amount', 110_000);
        $this->assertSame(0, $this->reverser([])->assertStatus(422)->json('data.id') ?? 0, 'le crédit ne se rend qu’une fois');
    }

    private function annuler(LeasePayment $ligne): void
    {
        $this->actingAsApi($this->admin)->postJson("/api/lease-payments/{$ligne->id}/annul", ['reason' => 'Saisi par erreur.'])->assertOk();
    }

    public function test_la_caution_recue_par_le_bailleur_est_chez_lui_et_lui_seul_la_rend(): void
    {
        $caution = $this->du(400_000, LeasePaymentType::Deposit);
        $this->regler($caution, $this->bailleur);
        $this->assertSame(0, DB::table('payout_clawbacks')->count());
        $detenues = fn (): int => (int) $this->actingAsApi($this->admin)->getJson('/api/dashboard/agency')->assertOk()->json('data.finance.deposits_held');
        $this->assertSame(0, $detenues());

        $this->bail->forceFill(['status' => LeaseStatus::Terminated, 'terminated_at' => now()])->save();
        $this->actingAsApi($this->admin)->postJson("/api/leases/{$this->bail->id}/deposit-refund", ['amount' => 400_000])
            ->assertStatus(422)->assertJsonPath('code', 'deposit_refund.held_by_landlord');
        $this->actingAsApi($this->bailleur)->postJson("/api/leases/{$this->bail->id}/deposit-refund", ['amount' => 300_000])->assertStatus(422);
        $this->postJson("/api/leases/{$this->bail->id}/deposit-refund", ['amount' => 300_000, 'reason' => 'Peinture à refaire'])->assertSuccessful();

        $this->bail->refresh();
        $this->assertSame([300_000, 100_000, 0], [(int) $this->bail->deposit_refunded_amount, (int) $this->bail->deposit_retained_amount, (int) $this->bail->deposit_remaining]);
        $this->assertSame(0, Payout::query()->count());
        $this->assertSame(0, DB::table('payout_clawbacks')->count());
        $this->assertSame(0, $detenues());
    }

    public function test_la_caution_recue_par_l_agence_reste_rendue_par_elle(): void
    {
        $this->regler($this->du(400_000, LeasePaymentType::Deposit), $this->agent);
        $this->assertSame(400_000, (int) $this->actingAsApi($this->admin)->getJson('/api/dashboard/agency')->assertOk()->json('data.finance.deposits_held'));
        $this->bail->forceFill(['status' => LeaseStatus::Terminated, 'terminated_at' => now()])->save();
        $this->actingAsApi($this->admin)->postJson("/api/leases/{$this->bail->id}/deposit-refund", ['amount' => 400_000])->assertSuccessful();
        $this->assertSame(1, Payout::query()->count());
    }

    /** @param  array<string, mixed>  $corps */
    private function rembourser(BookingPayment $acompte, array $corps, ?User $par = null): TestResponse
    {
        return $this->actingAsApi($par ?? $this->bailleur)->postJson("/api/booking-payments/{$acompte->id}/refund", ['refund_amount' => 30_000, ...$corps]);
    }

    public function test_un_acompte_verse_puis_rendu_par_le_bailleur_lui_rend_la_commission(): void
    {
        $acompte = $this->acompte($this->agent);
        $this->verse($this->reverser([], [$acompte->id])->assertJsonPath('data.net_amount', 27_600));

        $this->rembourser($acompte, [])->assertStatus(422)->assertJsonValidationErrors('returned_by');
        $this->rembourser($acompte, ['returned_by' => 'landlord'])->assertOk();
        $this->assertSame([1, 0], [Payout::query()->count(), DB::table('payout_clawbacks')->count()]);
        $this->assertSame(2_400, (int) DB::table('payout_credits')->sole()->amount);

        $loyer = $this->du();
        $this->regler($loyer, $this->agent);
        $this->reverser([$loyer->id])->assertCreated()->assertJsonPath('data.credit_amount', 2_400)->assertJsonPath('data.net_amount', 182_400);
    }

    public function test_non_verse_l_agence_lui_doit_tout_l_acompte(): void
    {
        $acompte = $this->acompte($this->agent);
        $this->rembourser($acompte, ['returned_by' => 'landlord'])->assertOk();

        $this->assertSame([0, 0], [Payout::query()->count(), DB::table('payout_clawbacks')->count()]);
        $this->assertSame(30_000, (int) DB::table('payout_credits')->sole()->amount);
        $this->assertSame(30_000, (int) $this->preparation()['totals']['credit']);
        $this->assertSame(30_000, (int) $this->releve()['totals']['remaining_to_pay']);
        $this->assertSame(1, app(PiecesNonReversees::class)->compte($this->bailleur, $this->agence->id, true));
        $this->reverser([])->assertCreated()->assertJsonPath('data.net_amount', 30_000);
    }

    public function test_la_fiche_dit_a_qui_se_pose_la_question(): void
    {
        $acompte = $this->acompte($this->agent);
        $lu = fn (User $lecteur): mixed => $this->actingAs($lecteur)->getJson("/api/bookings/{$acompte->booking_id}")->assertOk()->json('data.abilities');

        $this->assertSame([true, true], [$lu($this->bailleur)['refund'], $lu($this->bailleur)['choose_refund_payer']]);
        $this->assertSame([true, false], [$lu($this->admin)['refund'], $lu($this->admin)['choose_refund_payer']]);
    }

    public function test_rendu_par_l_agence_l_acompte_verse_se_reprend(): void
    {
        $acompte = $this->acompte($this->agent);
        $this->verse($this->reverser([], [$acompte->id]));
        $this->rembourser($acompte, ['returned_by' => 'agency'])->assertOk();

        $this->assertSame(2, Payout::query()->count(), 'le remboursement a son reversement constaté');
        $this->assertSame([27_600, 0], [(int) DB::table('payout_clawbacks')->sole()->amount, DB::table('payout_credits')->count()]);
    }

    public function test_l_acompte_qu_il_a_recu_et_rendu_ne_doit_rien(): void
    {
        $acompte = $this->acompte($this->bailleur);
        $this->rembourser($acompte, ['returned_by' => 'landlord'])->assertOk();

        $this->assertSame([0, 0, 0], [Payout::query()->count(), DB::table('payout_clawbacks')->count(), DB::table('payout_credits')->count()]);
    }

    /** TCK-4090 (P351.03) — les frais sont à l'agence : reçus par le bailleur, il les lui doit ; la caution et « autre » sont chez lui, sans rien devoir. */
    public function test_les_frais_recus_par_le_bailleur_sont_dus_a_l_agence_et_sa_caution_est_chez_lui(): void
    {
        $frais = $this->acompte($this->bailleur, 15_000, BookingPaymentType::Fee);
        $this->assertTrue($frais->received_by_landlord);
        $this->assertSame(['commission', 15_000], [DB::table('payout_clawbacks')->sole()->part, (int) DB::table('payout_clawbacks')->sole()->amount]);
        foreach ([BookingPaymentType::SecurityDeposit, BookingPaymentType::Other] as $type) {
            $this->assertTrue($this->acompte($this->bailleur, 20_000, $type)->received_by_landlord, $type->value);
            $this->assertFalse($this->acompte($this->agent, 20_000, $type)->received_by_landlord);
        }
        $this->assertSame(1, DB::table('payout_clawbacks')->count());

        // Retenus, puis rendus au client par lui : l'agence les lui doit.
        $loyer = $this->du();
        $this->regler($loyer, $this->agent);
        $this->verse($this->reverser([$loyer->id])->assertJsonPath('data.net_amount', 165_000));
        $this->rembourser($frais, ['refund_amount' => 15_000, 'returned_by' => 'landlord'])->assertOk();
        $this->assertSame(15_000, (int) DB::table('payout_credits')->sole()->amount);
    }

    /** TCK-4090 (P351.01) — la commission payée autrement, « soldée à la main », se rend aussi quand l'encaissement s'annule. */
    public function test_la_commission_soldee_a_la_main_se_rend_si_l_encaissement_s_annule(): void
    {
        $loyer = $this->du();
        $this->regler($loyer, $this->bailleur);
        $reprise = (int) DB::table('payout_clawbacks')->sole()->id;
        $this->actingAsApi($this->admin)->postJson("/api/payout-clawbacks/{$reprise}/settle", ['note' => 'Payée en espèces'])->assertOk();

        $this->annuler($loyer);

        $this->assertSame(20_000, (int) DB::table('payout_credits')->sole()->amount);
    }
}
