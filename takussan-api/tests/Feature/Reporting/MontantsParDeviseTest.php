<?php

namespace Tests\Feature\Reporting;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Customer;
use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3192 (P258.03) — aucune somme d'argent ne mêle deux devises : la devise de l'agence tient les
 * montants d'avant, chaque autre devise suit dans `other_currencies`, sans conversion. Vaut pour le
 * registre, la synthèse de « Argent » et la balance âgée ; les comptes portent sur toutes les devises.
 */
class MontantsParDeviseTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $landlord;

    private Lease $enFrancs;

    private Lease $enEuros;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-11-15 10:00:00');
        $this->agency = Agency::factory()->create();
        $this->landlord = User::factory()->create();
        [$this->enFrancs, $this->enEuros] = [$this->bail(), $this->bail()];
        $this->actingAsApi($this->agencyAdmin($this->agency));
    }

    private function bail(): Lease
    {
        return Lease::factory()->active()->create([
            'property_id' => Property::factory()->create(['user_id' => $this->landlord->id, 'agency_id' => $this->agency->id])->id,
            'landlord_id' => $this->landlord->id, 'agency_id' => $this->agency->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agency->id])->id,
        ]);
    }

    private function echeance(Lease $lease, float $montant, string $devise, array $plus = []): LeasePayment
    {
        return LeasePayment::factory()->create([
            'lease_id' => $lease->id, 'payer_id' => $lease->tenant_id, 'amount' => $montant, 'currency' => $devise,
            'status' => PaymentStatus::Paid, 'payment_type' => LeasePaymentType::Rent, 'paid_at' => '2026-11-04 09:00:00',
            'due_date' => '2026-11-05', 'period_start' => '2026-11-01', 'period_end' => '2026-11-30', 'late_fee_amount' => null,
            ...$plus,
        ]);
    }

    /** @return array<string, mixed> */
    private function impaye(string $echeance = '2026-11-01'): array
    {
        return ['status' => PaymentStatus::Pending, 'paid_at' => null, 'due_date' => $echeance];
    }

    /** @return array<string, mixed> */
    private function lire(string $chemin): array
    {
        return $this->getJson("/api/agencies/{$this->agency->id}/{$chemin}")->assertOk()->json('data');
    }

    /** @return array<string, mixed> */
    private function totaux(string $filtres = ''): array
    {
        return $this->getJson('/api/payments/history?per_page=1'.$filtres)->assertOk()->json('meta.totals');
    }

    public function test_un_loyer_en_euros_ne_change_pas_l_encaisse_en_francs(): void
    {
        $this->echeance($this->enFrancs, 300_000, 'XOF');
        $avant = $this->lire('finance/summary?period=2026-11')['collected'];
        $this->assertEquals(300_000, $avant['amount']);
        $this->assertArrayNotHasKey('other_currencies', $avant, 'une seule devise : la réponse garde sa forme');

        $this->echeance($this->enEuros, 1_000, 'EUR');
        $this->echeance($this->enEuros, 400, 'EUR', ['paid_at' => '2026-10-04 09:00:00']);
        $booking = Booking::factory()->create(['property_id' => $this->enEuros->property_id, 'agency_id' => $this->agency->id]);
        BookingPayment::factory()->create([
            'booking_id' => $booking->id, 'amount' => 50, 'currency' => 'EUR', 'payment_type' => BookingPaymentType::Deposit,
            'status' => PaymentStatus::Paid, 'paid_at' => '2026-11-06 09:00:00', 'refund_amount' => null,
        ]);

        $collected = $this->lire('finance/summary?period=2026-11')['collected'];
        $this->assertEquals(300_000, $collected['amount']);
        $this->assertSame(3, $collected['count'], 'le compte porte sur toutes les devises');
        $this->assertEquals(0, $collected['previous_amount']);
        $this->assertEquals([['currency' => 'EUR', 'amount' => 1_050, 'previous_amount' => 400]], $collected['other_currencies']);
    }

    public function test_les_impayes_de_la_synthese_se_disent_par_devise_tranches_comprises(): void
    {
        $this->echeance($this->enFrancs, 200_000, 'XOF', $this->impaye('2026-11-10'));
        $this->echeance($this->enEuros, 900, 'EUR', $this->impaye('2026-09-01'));

        $overdue = $this->lire('finance/summary?period=2026-11')['overdue'];

        $this->assertEquals([200_000, 2, 2], [$overdue['amount'], $overdue['count'], $overdue['leases_count']]);
        $this->assertEquals([['currency' => 'EUR', 'amount' => 900]], $overdue['other_currencies']);
        $this->assertEquals(['count' => 1, 'amount' => 200_000], $overdue['by_age']['under_8']);
        $this->assertEquals(['count' => 1, 'amount' => 0, 'other_currencies' => [['currency' => 'EUR', 'amount' => 900]]], $overdue['by_age']['over_30']);
    }

    public function test_les_reversements_les_factures_et_les_cautions_de_la_synthese_aussi(): void
    {
        foreach ([[PayoutStatus::AwaitingApproval, 400_000, 'XOF'], [PayoutStatus::AwaitingApproval, 700, 'EUR'], [PayoutStatus::Pending, 80, 'USD']] as [$statut, $net, $devise]) {
            Payout::factory()->create([
                'agency_id' => $this->agency->id, 'landlord_id' => $this->landlord->id, 'status' => $statut,
                'gross_amount' => $net, 'commission_amount' => 0, 'net_amount' => $net, 'currency' => $devise,
            ]);
        }
        foreach ([[90_000, 'XOF'], [120, 'EUR']] as [$montant, $devise]) {
            Invoice::factory()->create(['agency_id' => $this->agency->id, 'status' => InvoiceStatus::Draft, 'total_amount' => $montant, 'currency' => $devise]);
        }
        $this->echeance($this->enFrancs, 150_000, 'XOF', ['payment_type' => LeasePaymentType::Deposit]);
        $this->echeance($this->enEuros, 600, 'EUR', ['payment_type' => LeasePaymentType::Deposit]);

        $data = $this->lire('finance/summary?period=2026-11');

        $eur = fn (float $montant): array => ['currency' => 'EUR', 'amount' => $montant];
        $this->assertEquals([400_000, 2, 1, [$eur(700)]], [
            $data['payouts_awaiting_approval']['amount'], $data['payouts_awaiting_approval']['count'],
            $data['payouts_awaiting_approval']['landlords_count'], $data['payouts_awaiting_approval']['other_currencies'],
        ]);
        $this->assertEquals([0, 1, [['currency' => 'USD', 'amount' => 80]]], [
            $data['payouts_pending']['amount'], $data['payouts_pending']['count'], $data['payouts_pending']['other_currencies'],
        ]);
        $this->assertEquals([400_000, 3, 1, [$eur(700), ['currency' => 'USD', 'amount' => 80]]], [
            $data['payouts_open']['amount'], $data['payouts_open']['count'],
            $data['payouts_open']['landlords_count'], $data['payouts_open']['other_currencies'],
        ]);
        $this->assertEquals(['count' => 2, 'amount' => 90_000, 'other_currencies' => [$eur(120)]], $data['invoices_draft']);
        $this->assertEquals(150_000, $data['deposits_held']);
        $this->assertEquals([$eur(600)], $data['deposits_held_other_currencies']);
    }

    public function test_la_balance_agee_separe_les_devises_dans_chaque_case(): void
    {
        $this->echeance($this->enFrancs, 200_000, 'XOF', $this->impaye());
        $this->echeance($this->enEuros, 900, 'EUR', $this->impaye());
        $this->echeance($this->enFrancs, 150_000, 'XOF', ['payment_type' => LeasePaymentType::Deposit]);
        $this->echeance($this->enEuros, 600, 'EUR', ['payment_type' => LeasePaymentType::Deposit]);

        $data = $this->lire('finance/aging?group_by=landlord');

        $case = ['count' => 2, 'amount' => 200_000, 'other_currencies' => [['currency' => 'EUR', 'amount' => 900]]];
        $this->assertSame('XOF', $data['currency']);
        $this->assertEquals($case, $data['buckets']['1_30']);
        $this->assertEquals($case, $data['total']);
        $this->assertCount(1, $data['rows'], 'un bailleur, une ligne, quelles que soient ses devises');
        $this->assertEquals($case, $data['rows'][0]['buckets']['1_30']);
        $this->assertEquals($case, $data['rows'][0]['total']);
        $caution = [['currency' => 'EUR', 'amount' => 600]];
        $this->assertEquals([150_000, $caution], [$data['deposits_held']['total'], $data['deposits_held']['other_currencies']]);
        $this->assertEquals([150_000, $caution], [$data['deposits_held']['by_landlord'][0]['amount'], $data['deposits_held']['by_landlord'][0]['other_currencies']]);
    }

    public function test_le_pdf_de_la_balance_agee_dit_les_deux_montants(): void
    {
        $this->echeance($this->enFrancs, 200_000, 'XOF', $this->impaye());
        $this->echeance($this->enEuros, 900, 'EUR', $this->impaye());

        $html = view('pdf.reports.aged-balance', [
            'title' => 'Balance', 'document_label' => 'Balance', 'agency' => $this->agency, 'landlord_name' => null,
            'balance' => $this->lire('finance/aging'),
        ])->render();
        $texte = preg_replace('/[\s\x{00A0}\x{202F}]+/u', ' ', strip_tags($html));

        $this->assertStringContainsString('200 000 F CFA + 900,00 €', $texte);
        $this->assertStringNotContainsString('200 900', $texte);
    }

    public function test_le_registre_totalise_par_devise_celle_de_l_agence_d_abord(): void
    {
        $this->echeance($this->enFrancs, 300_000, 'XOF');
        $this->echeance($this->enEuros, 1_000, 'EUR');
        $this->echeance($this->enEuros, 600, 'EUR', ['payment_type' => LeasePaymentType::Deposit]);

        foreach (['', "&filter[agency_id]={$this->agency->id}"] as $filtre) {
            $totaux = $this->totaux($filtre);

            $this->assertSame(['XOF', 3], [$totaux['currency'], $totaux['count']]);
            $this->assertEquals([300_000, 300_000, 0], [$totaux['amount'], $totaux['paid_amount'], $totaux['deposits_amount']]);
            $this->assertCount(1, $totaux['other_currencies']);
            $this->assertEquals(
                ['currency' => 'EUR', 'amount' => 1_600, 'paid_amount' => 1_600, 'remaining_amount' => 0, 'deposits_amount' => 600, 'deposit_refunds_amount' => 0, 'received_by_landlord_amount' => 0],
                $totaux['other_currencies'][0],
            );
        }
    }

    /** Un bailleur sans agence : la devise la plus fréquente de sa sélection tient les montants. */
    public function test_sans_agence_la_devise_la_plus_frequente_passe_devant(): void
    {
        $this->echeance($this->enEuros, 1_000, 'EUR');
        $this->echeance($this->enEuros, 500, 'EUR', ['paid_at' => '2026-11-05 09:00:00']);
        $this->echeance($this->enFrancs, 300_000, 'XOF');
        $this->landlord->ownerProfiles()->firstOrCreate(['agency_id' => $this->agency->id], ['status' => 'active']);
        $this->actingAsApi($this->landlord);

        $totaux = $this->totaux();

        $this->assertSame('EUR', $totaux['currency']);
        $this->assertEquals(1_500, $totaux['amount']);
        $this->assertEquals([['XOF', 300_000]], array_map(fn (array $a) => [$a['currency'], $a['amount']], $totaux['other_currencies']));
    }
}
