<?php

namespace Tests\Feature\Api;

use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\Capability;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\Property;
use App\Models\ServiceProviderBill;
use App\Notifications\CodedNotification;
use App\Services\Dashboard\PortfolioMetrics;
use App\Services\Payout\PayoutCalculator;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * TCK-594 (AC5) — le relevé de gérance : ce qui a été encaissé, retenu et reversé, pour un mois ou
 * une année, lu par le bailleur et par le personnel de son agence qui détient `payouts.create`.
 */
class OwnerStatementTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    /** Le jeu d'AC1 reversé avec une facture d'intervention refacturable de 15 000, versé le 30 septembre. */
    private function paidOutSeptember(): array
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $lease = $this->leaseOf($agency, $landlord, 10);
        [$rent, $charges] = $this->septemberOf($lease);
        $bill = ServiceProviderBill::factory()->validated()->create([
            'agency_id' => $agency->id, 'property_id' => $lease->property_id, 'amount' => 15_000,
        ]);
        Sanctum::actingAs($this->agencyAgent($agency));
        $id = $this->postJson('/api/payouts', [
            'landlord_id' => $landlord->id,
            'lease_payment_ids' => [$rent->id, $charges->id],
            'service_provider_bill_ids' => [$bill->id],
        ])->assertCreated()->assertJsonPath('data.net_amount', 183000)->json('data.id');
        // Versé en septembre : depuis P177.03 (TCK-2041), le versé et les frais d'un relevé sont ceux
        // des reversements versés dans la période.
        Payout::query()->whereKey($id)->update(['status' => 'completed', 'processed_at' => '2026-09-30 09:00:00']);

        return [$agency, $landlord, Payout::findOrFail($id), $lease];
    }

    public function test_ac5_september_collected_commission_fees_net_and_the_payout_reference(): void
    {
        [, $landlord, $payout] = $this->paidOutSeptember();
        Sanctum::actingAs($landlord);

        $data = $this->getJson('/api/owner-statements?period=2026-09')->assertOk()->json('data');

        $this->assertSame([220000, 22000, 15000, 183000], array_map('intval', [
            $data['totals']['gross'], $data['totals']['commission'], $data['totals']['fees'], $data['totals']['net'],
        ]));
        $this->assertSame([$payout->reference_number], array_column($data['payouts'], 'reference_number'));
        $this->assertCount(1, $data['properties']);
        // Le loyer `pending` de septembre est un impayé de la période.
        $this->assertSame(1, $data['unpaid']['count']);

        $this->get('/api/owner-statements/pdf?period=2026-09')->assertOk()->assertHeader('Content-Type', 'application/pdf');
        $csv = $this->get('/api/owner-statements/csv?period=2026-09')->assertOk()->streamedContent();
        $this->assertStringContainsString($payout->reference_number, $csv);
    }

    /**
     * P93.02 (TCK-1175) — « Impayés de la période » : les seuls loyers échus avant aujourd'hui, et
     * jamais ceux d'un bail supprimé, comme {@see PortfolioMetrics::overdue()}.
     */
    public function test_p93_02_unpaid_counts_only_past_due_rents_of_live_leases(): void
    {
        Carbon::setTestNow('2026-07-03 12:00:00');
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $lease = $this->leaseOf($agency, $landlord);
        $deleted = $this->leaseOf($agency, $landlord);
        $owed = fn (Lease $l, float $amount, string $due) => $this->leasePayment($l, $amount, LeasePaymentType::Rent, null, PaymentStatus::Pending)
            ->forceFill(['due_date' => $due, 'period_start' => '2026-07-01', 'period_end' => '2026-07-31'])->save();
        $owed($lease, 30_000, '2026-07-02');
        $owed($lease, 100_000, '2026-07-25');
        $owed($deleted, 70_000, '2026-07-01');
        $deleted->delete();
        Sanctum::actingAs($landlord);

        $unpaid = $this->getJson('/api/owner-statements?period=2026-07')->assertOk()->json('data.unpaid');

        $this->assertSame(1, $unpaid['count']);
        $this->assertEquals(30000, $unpaid['amount']);
    }

    public function test_ac5_another_landlord_and_an_agent_without_payouts_create_get_403(): void
    {
        [$agency, $landlord] = $this->paidOutSeptember();
        $query = "/api/owner-statements?period=2026-09&landlord_id={$landlord->id}&agency_id={$agency->id}";

        Sanctum::actingAs($this->landlordOf($agency));
        $this->getJson($query)->assertForbidden();

        Sanctum::actingAs($this->agentWithout($agency, Capability::PayoutsCreate));
        $this->getJson($query)->assertForbidden();

        Sanctum::actingAs($this->agencyAgent($this->moneyAgency()));
        $this->getJson($query)->assertForbidden();

        Sanctum::actingAs($this->agencyAgent($agency));
        $this->getJson($query)->assertOk()->assertJsonPath('data.totals.net', 183000);
    }

    public function test_ac5_the_year_sums_the_months_and_a_deposit_refund_is_not_a_payout_of_the_landlord(): void
    {
        [, $landlord, , $lease] = $this->paidOutSeptember();
        $october = $this->leasePayment($lease, 200_000, LeasePaymentType::Rent, '2026-10-10 10:00:00');
        // Un `Payout` locataire (caution rendue) qui porterait une pièce de la période — une donnée
        // d'avant la reprise : le relevé du bailleur ne le lit pas.
        Payout::factory()->create([
            'agency_id' => $lease->agency_id, 'landlord_id' => $landlord->id, 'payee_role' => 'tenant', 'net_amount' => 400_000,
        ])->leasePayments()->attach($october->id);
        Sanctum::actingAs($landlord);

        $year = $this->getJson('/api/owner-statements?period=2026')->assertOk()->json('data');

        $this->assertTrue($year['annual']);
        $this->assertSame(420000, (int) $year['totals']['gross']);
        $this->assertSame(1, count($year['payouts']));
        $this->getJson('/api/owner-statements?period=2026-13')->assertStatus(422);
    }

    /**
     * P177.04 (TCK-1783) — le bailleur dont les seuls encaissements du mois sont des acomptes de
     * séjour est avisé comme les autres : le relevé les compte ({@see PayoutCalculator::bookingPayments}).
     */
    public function test_p177_04_a_landlord_with_only_stay_advances_is_notified_once(): void
    {
        Notification::fake();
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $property = Property::factory()->create(['agency_id' => $agency->id, 'user_id' => $landlord->id]);
        $booking = Booking::factory()->create(['property_id' => $property->id, 'agency_id' => $agency->id]);
        BookingPayment::factory()->create([
            'booking_id' => $booking->id, 'amount' => 50_000, 'payment_type' => BookingPaymentType::Advance,
            'status' => PaymentStatus::Paid, 'paid_at' => '2026-09-10 10:00:00',
        ]);

        $this->artisan('payouts:send-owner-statements', ['--period' => '2026-09'])->assertSuccessful();
        $this->artisan('payouts:send-owner-statements', ['--period' => '2026-09'])->assertSuccessful();

        Notification::assertSentToTimes($landlord, CodedNotification::class, 1);
    }

    /**
     * P177.06 (TCK-1785) — les impayés sont jugés au jour du rendu, et le relevé le dit ; le CSV
     * porte le total versé et sa date de rendu, après `totals`.
     */
    public function test_p177_06_unpaid_are_dated_and_the_csv_carries_paid_out_and_its_rendering_time(): void
    {
        [$agency, $landlord] = $this->paidOutSeptember();
        Payout::query()->update(['status' => 'completed']);
        Carbon::setTestNow('2026-10-02 09:30:00');
        Sanctum::actingAs($landlord);

        $data = $this->getJson('/api/owner-statements?period=2026-09')->assertOk()->json('data');
        $this->assertSame('2026-10-02', $data['unpaid']['as_of']);
        $this->assertSame(1, $data['unpaid']['count']);

        app()->setLocale('fr');
        $html = view('pdf.statements.owner', [
            'title' => 'Relevé', 'document_label' => 'Relevé', 'agency' => $agency, 'statement' => $data,
        ])->render();
        $this->assertStringContainsString('Impayés de la période au 02/10/2026 : 1', html_entity_decode($html, ENT_QUOTES | ENT_HTML5, 'UTF-8'));

        $csv = $this->get('/api/owner-statements/csv?period=2026-09')->assertOk()->streamedContent();
        $rows = array_map(fn (string $l): array => str_getcsv($l, ';'), array_values(array_filter(explode("\n", $csv))));
        $this->assertSame(['type', 'reference', 'property_id', 'paid_at', 'amount', 'commission'], $rows[0]);
        $this->assertSame(['totals', 'paid_out', 'generated_at'], array_slice(array_column($rows, 0), -3));
        $this->assertSame(['paid_out', '', '', '', '183000', ''], $rows[count($rows) - 2]);
        $this->assertSame('generated_at', $rows[count($rows) - 1][0]);
        $this->assertSame(Carbon::now()->toIso8601String(), $rows[count($rows) - 1][3]);
    }

    public function test_the_monthly_command_notifies_each_landlord_once(): void
    {
        Notification::fake();
        [, $landlord] = $this->paidOutSeptember();

        $this->artisan('payouts:send-owner-statements', ['--period' => '2026-09'])->assertSuccessful();
        $this->artisan('payouts:send-owner-statements', ['--period' => '2026-09'])->assertSuccessful();

        Notification::assertSentToTimes($landlord, CodedNotification::class, 1);
    }

    /**
     * TCK-3230 (P268.02) — la commande est mensuelle et passe sur toutes les agences : un relevé qui ne se calcule pas
     * (ici, une pièce dont la lecture échoue : une autre devise n'est plus un échec depuis P268.01) n'arrête pas les autres, fait sortir la commande en
     * échec, et ce bailleur est servi à la relance.
     */
    public function test_un_bailleur_en_echec_n_arrete_pas_les_autres_et_sera_servi_a_la_relance(): void
    {
        Notification::fake();
        $agence = $this->moneyAgency();
        $autreAgence = $this->moneyAgency();
        [$enEchec, $voisin, $ailleurs] = [$this->landlordOf($agence), $this->landlordOf($agence), $this->landlordOf($autreAgence)];
        [$loyer] = $this->septemberOf($this->leaseOf($agence, $enEchec));
        $this->septemberOf($this->leaseOf($agence, $voisin));
        $this->septemberOf($this->leaseOf($autreAgence, $ailleurs));
        $panne = true;
        LeasePayment::retrieved(function (LeasePayment $piece) use (&$panne, $loyer): void {
            throw_if($panne && $piece->id === $loyer->id, new RuntimeException('pièce illisible'));
        });
        $releves = fn (): array => DB::table('owner_statement_snapshots')->orderBy('landlord_id')->pluck('landlord_id')->all();

        foreach (range(1, 2) as $passage) {
            $this->artisan('payouts:send-owner-statements', ['--period' => '2026-09'])->assertFailed();
            $this->assertSame([$voisin->id, $ailleurs->id], $releves(), "passage {$passage}");
            Notification::assertNotSentTo($enEchec, CodedNotification::class);
        }

        $panne = false;
        $this->artisan('payouts:send-owner-statements', ['--period' => '2026-09'])->assertSuccessful();

        $this->assertSame([$enEchec->id, $voisin->id, $ailleurs->id], $releves());
        foreach ([$enEchec, $voisin, $ailleurs] as $bailleur) {
            Notification::assertSentToTimes($bailleur, CodedNotification::class, 1);
        }
    }

    /**
     * P177.02 (TCK-2017) — la commission d'une pièce reversée est celle que le reversement a
     * retenue : copiée ligne par ligne dans le pivot à sa création, elle ne suit plus le taux
     * d'agence du jour. Une pièce de la même période encaissée après le changement, elle, prend le nouveau.
     */
    public function test_p177_02_a_paid_out_month_keeps_the_commission_its_payout_retained_after_the_agency_rate_changes(): void
    {
        $agency = $this->moneyAgency(['commission_rate' => 8]);
        $landlord = $this->landlordOf($agency);
        $lease = $this->leaseOf($agency, $landlord, null);
        [$rent, $charges] = $this->septemberOf($lease);
        $booking = Booking::factory()->create(['property_id' => $lease->property_id, 'agency_id' => $agency->id]);
        $advance = BookingPayment::factory()->create([
            'booking_id' => $booking->id, 'amount' => 50_000, 'payment_type' => BookingPaymentType::Advance,
            'status' => PaymentStatus::Paid, 'paid_at' => '2026-09-15 10:00:00',
        ]);
        Sanctum::actingAs($this->agencyAgent($agency));
        $id = $this->postJson('/api/payouts', [
            'landlord_id' => $landlord->id,
            'lease_payment_ids' => [$rent->id, $charges->id],
            'booking_payment_ids' => [$advance->id],
        ])->assertCreated()->assertJsonPath('data.commission_amount', 21600)->json('data.id');
        Payout::query()->whereKey($id)->update(['status' => 'completed', 'processed_at' => '2026-09-30 09:00:00']);

        // La copie par ligne, posée à la création.
        $this->assertDatabaseHas('payout_lease_payment', [
            'payout_id' => $id, 'lease_payment_id' => $rent->id, 'amount' => 200000, 'commission_rate' => 8, 'commission_amount' => 16000,
        ]);
        $this->assertDatabaseHas('payout_booking_payment', [
            'payout_id' => $id, 'booking_payment_id' => $advance->id, 'amount' => 50000, 'commission_rate' => 8, 'commission_amount' => 4000,
        ]);

        // Une pièce de septembre encaissée après le changement de taux, pas encore reversée (P283.02).
        $agency->update(['commission_rate' => 12]);
        $this->leasePayment($lease, 10_000, LeasePaymentType::Charges, '2026-09-28 10:00:00');
        Sanctum::actingAs($landlord);

        $data = $this->getJson('/api/owner-statements?period=2026-09')->assertOk()->json('data');

        // 21 600 retenus par le reversement + 1 200 (12 % de 10 000) pour la pièce non reversée.
        $this->assertSame([280000, 22800, 257200, 248400], array_map('intval', [
            $data['totals']['gross'], $data['totals']['commission'], $data['totals']['net'], $data['totals']['paid_out'],
        ]));
        $rates = array_column($data['lines']['lease_payments'], 'commission_rate', 'id');
        $this->assertEquals(8, $rates[$rent->id]);
        $this->assertEquals(12, end($rates));
        $this->assertEquals(8, $data['lines']['booking_payments'][0]['commission_rate']);
    }

    /**
     * P177.03 (TCK-2041) — un reversement qui porte des pièces de septembre et d'octobre, versé le
     * 5 octobre : brut et commission restent ventilés par pièce, le versé et les frais vont au mois
     * de `processed_at`, et la somme des mois rejoint l'année.
     */
    public function test_p177_03_paid_out_and_fees_go_to_the_month_of_processed_at_and_the_months_sum_to_the_year(): void
    {
        $agency = $this->moneyAgency();
        $landlord = $this->landlordOf($agency);
        $lease = $this->leaseOf($agency, $landlord, 10);
        $september = $this->leasePayment($lease, 200_000);
        $october = $this->leasePayment($lease, 200_000, LeasePaymentType::Rent, '2026-10-02 10:00:00');
        $bill = ServiceProviderBill::factory()->validated()->create([
            'agency_id' => $agency->id, 'property_id' => $lease->property_id, 'amount' => 15_000,
        ]);
        Sanctum::actingAs($this->agencyAgent($agency));
        $id = $this->postJson('/api/payouts', [
            'landlord_id' => $landlord->id,
            'lease_payment_ids' => [$september->id, $october->id],
            'service_provider_bill_ids' => [$bill->id],
        ])->assertCreated()->assertJsonPath('data.net_amount', 345000)->json('data.id');
        Payout::query()->whereKey($id)->update(['status' => 'completed', 'processed_at' => '2026-10-05 09:00:00']);
        Sanctum::actingAs($landlord);

        $totals = fn (string $period): array => array_map('intval', array_intersect_key(
            $this->getJson("/api/owner-statements?period={$period}")->assertOk()->json('data.totals'),
            array_flip(['gross', 'commission', 'fees', 'net', 'paid_out']),
        ));

        $sep = $totals('2026-09');
        $oct = $totals('2026-10');
        $year = $totals('2026');
        $this->assertSame(['gross' => 200000, 'commission' => 20000, 'fees' => 0, 'net' => 180000, 'paid_out' => 0], $sep);
        $this->assertSame(['gross' => 200000, 'commission' => 20000, 'fees' => 15000, 'net' => 165000, 'paid_out' => 345000], $oct);
        $this->assertSame(['gross' => 400000, 'commission' => 40000, 'fees' => 15000, 'net' => 345000, 'paid_out' => 345000], $year);
        foreach (['gross', 'commission', 'fees', 'net', 'paid_out'] as $key) {
            $this->assertSame($year[$key], $sep[$key] + $oct[$key], $key);
        }

        // Le reversement reste cité en septembre, qui porte une de ses pièces, mais n'y est pas « versé ce mois ».
        $payouts = fn (string $period): array => array_column(
            $this->getJson("/api/owner-statements?period={$period}")->json('data.payouts'), 'paid_in_period', 'id',
        );
        $this->assertSame([$id => false], $payouts('2026-09'));
        $this->assertSame([$id => true], $payouts('2026-10'));

        $statement = $this->getJson('/api/owner-statements?period=2026-10')->json('data');
        app()->setLocale('fr');
        $html = html_entity_decode(view('pdf.statements.owner', [
            'title' => 'Relevé', 'document_label' => 'Relevé', 'agency' => $agency, 'statement' => $statement,
        ])->render(), ENT_QUOTES | ENT_HTML5, 'UTF-8');
        $this->assertStringContainsString('Versé ce mois', $html);
    }
}
