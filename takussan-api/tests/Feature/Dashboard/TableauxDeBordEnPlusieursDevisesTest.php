<?php

namespace Tests\Feature\Dashboard;

use App\Models\Agency;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\KpiConfig;
use App\Models\Lease;
use App\Models\Payout;
use App\Models\User;
use App\Services\Reporting\PlatformMetricsSnapshotter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P268.06 (TCK-3242) — un loyer, une caution, un impayé ou un reversement en EUR ne change aucun montant en
 * XOF des tableaux de bord de l'agence et du bailleur, ni de la console : la devise de l'agence garde ses
 * clés, chaque autre suit dans `other_currencies`, sans conversion.
 */
class TableauxDeBordEnPlusieursDevisesTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $bailleur;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-09-20 10:00:00');
        $this->agency = $this->moneyAgency();
        $this->bailleur = $this->landlordOf($this->agency);
        $this->admin = $this->agencyAdmin($this->agency);
        $this->pieces($this->bail(Currency::XOF, 100_000), 100_000);
    }

    private function bail(Currency $devise, int $loyer): Lease
    {
        $bail = $this->leaseOf($this->agency, $this->bailleur);
        $bail->forceFill([
            'currency' => $devise, 'monthly_rent' => $loyer, 'commission_amount' => $loyer / 10, 'status' => LeaseStatus::Active,
            'signed_at' => '2026-09-01 09:00:00',
        ])->save();

        return $bail;
    }

    /** Un loyer payé, une caution payée, un loyer en retard et un reversement versé, dans la devise du bail. */
    private function pieces(Lease $bail, float $montant): void
    {
        $this->leasePayment($bail, $montant)->forceFill(['currency' => $bail->currency, 'platform_fee_pct_at_payment' => 5])->save();
        $this->leasePayment($bail, 2 * $montant, LeasePaymentType::Deposit)->forceFill(['currency' => $bail->currency])->save();
        $this->leasePayment($bail, 3 * $montant, LeasePaymentType::Rent, null, PaymentStatus::Pending)->forceFill(['currency' => $bail->currency])->save();
        Payout::factory()->create([
            'agency_id' => $this->agency->id, 'landlord_id' => $this->bailleur->id, 'lease_id' => $bail->id, 'payee_role' => 'landlord',
            'status' => PayoutStatus::Completed, 'processed_at' => '2026-09-15 10:00:00', 'currency' => $bail->currency,
            'gross_amount' => $montant, 'commission_amount' => $montant / 10, 'fees_amount' => 0, 'net_amount' => $montant * 0.9,
        ]);
    }

    private function enEuros(): void
    {
        $this->pieces($this->bail(Currency::EUR, 1_000), 1_000);
    }

    /** @return array<string, mixed> les montants seuls : les comptes couvrent toutes les devises */
    private function montants(array $bloc): array
    {
        return array_filter($bloc, fn (string $cle): bool => ! str_ends_with($cle, '_count') && $cle !== 'other_currencies' && $cle !== 'rent_month', ARRAY_FILTER_USE_KEY);
    }

    public function test_l_accueil_de_l_agence_rend_un_total_par_devise(): void
    {
        $this->actingAsApi($this->admin);
        $url = '/api/dashboard/agency?include=timeseries&months=2';
        $avant = $this->getJson($url)->assertOk();
        $this->assertSame('XOF', $avant->json('data.finance.currency'));
        $this->assertArrayNotHasKey('other_currencies', $avant->json('data.finance'));
        $this->assertArrayNotHasKey('other_currencies', $avant->json('timeseries'));

        $this->enEuros();
        $apres = $this->getJson($url)->assertOk();

        $this->assertEquals($this->montants($avant->json('data.finance')), $this->montants($apres->json('data.finance')));
        $this->assertSame(2, $apres->json('data.finance.overdue_count'), 'les comptes couvrent toutes les devises');
        $this->assertEquals([[
            'currency' => 'EUR', 'revenue_month' => 1_000, 'lease_income_month' => 1_000, 'booking_income_month' => 0,
            'net_paid_out_month' => 900, 'deposits_held' => 2_000, 'commission_month' => 100, 'overdue_amount' => 3_000,
            'late_fees_outstanding_amount' => 0,
        ]], $apres->json('data.finance.other_currencies'));
        $this->assertEquals([0, 100_000], $apres->json('timeseries.revenue'));
        $this->assertEquals([0, 300_000], $apres->json('timeseries.overdue'));
        $this->assertEquals([['currency' => 'EUR', 'revenue' => [0, 1_000], 'overdue' => [0, 3_000]]], $apres->json('timeseries.other_currencies'));
    }

    public function test_le_taux_d_impayes_est_celui_de_la_devise_de_l_agence(): void
    {
        $this->actingAsApi($this->admin);
        $avant = $this->getJson('/api/dashboard/agency')->assertOk()->json('data.finance.unpaid_rate_percent');

        $this->leasePayment($this->bail(Currency::EUR, 1_000), 9_000_000, LeasePaymentType::Rent, null, PaymentStatus::Pending)
            ->forceFill(['currency' => 'EUR'])->save();

        $this->assertSame($avant, $this->getJson('/api/dashboard/agency')->assertOk()->json('data.finance.unpaid_rate_percent'));
    }

    public function test_les_tuiles_et_les_statistiques_disent_leur_devise(): void
    {
        KpiConfig::query()->create([
            'agency_id' => $this->agency->id, 'metric' => 'overdue_amount', 'label' => 'Impayés', 'format' => 'currency',
            'is_enabled' => true, 'sort_order' => 1,
        ]);
        $this->enEuros();
        $this->actingAsApi($this->admin);

        $tuile = collect($this->getJson('/api/dashboard/agency')->assertOk()->json('data.kpis'))->firstWhere('metric', 'overdue_amount');
        $this->assertEquals(300_000, $tuile['value']);
        $this->assertSame('XOF', $tuile['currency']);
        $this->assertEquals([['currency' => 'EUR', 'value' => 3_000]], $tuile['other_currencies']);

        $stats = $this->getJson("/api/agencies/{$this->agency->id}/stats")->assertOk()->json('data');
        $this->assertEquals([10_000, 'XOF'], [$stats['commission_month'], $stats['currency']]);
        $this->assertEquals([['currency' => 'EUR', 'commission_month' => 100]], $stats['other_currencies']);

        $accueil = $this->getJson('/api/dashboard/me')->assertOk()->json('data');
        $this->assertStringContainsString('"currency":"EUR"', json_encode($accueil));
    }

    public function test_l_accueil_du_bailleur_rend_un_total_par_devise(): void
    {
        $this->actingAsApi($this->bailleur);
        $url = '/api/dashboard/owner?include=timeseries&months=2';
        $avant = $this->getJson($url)->assertOk();
        $this->assertArrayNotHasKey('other_currencies', $avant->json('data.finance'));
        $this->assertArrayNotHasKey('other_currencies', $avant->json('data.finance.rent_month'));

        $this->enEuros();
        $apres = $this->getJson($url)->assertOk();

        $this->assertEquals($this->montants($avant->json('data.finance')), $this->montants($apres->json('data.finance')));
        $this->assertSame('XOF', $apres->json('data.finance.currency'));
        $this->assertSame(2, $apres->json('data.leases.active'));
        $this->assertEquals([[
            'currency' => 'EUR', 'cashflow_month' => 1_000, 'lease_income_month' => 1_000, 'booking_income_month' => 0,
            'net_paid_out_month' => 900, 'deposits_held' => 2_000, 'expected_monthly' => 1_000, 'overdue_amount' => 3_000,
        ]], $apres->json('data.finance.other_currencies'));

        $loyers = $apres->json('data.finance.rent_month');
        $this->assertSame([4, 2, 2], [$loyers['expected_count'], $loyers['received_count'], $loyers['overdue_count']]);
        $this->assertEquals([100_000, 300_000], [$loyers['received_amount'], $loyers['overdue_amount']]);
        $this->assertEquals([[
            'currency' => 'EUR', 'received_amount' => 1_000, 'overdue_amount' => 3_000, 'upcoming_amount' => 0, 'refunded_amount' => 0,
        ]], $loyers['other_currencies']);

        foreach (['cashflow', 'net_paid_out', 'expected'] as $serie) {
            $this->assertEquals($avant->json("timeseries.{$serie}"), $apres->json("timeseries.{$serie}"), $serie);
        }
        $this->assertEquals([[
            'currency' => 'EUR', 'cashflow' => [0, 1_000], 'net_paid_out' => [0, 900], 'expected' => [0, 4_000],
        ]], $apres->json('timeseries.other_currencies'));
    }

    public function test_le_bailleur_d_une_agence_en_euros_lit_d_abord_ses_euros(): void
    {
        $this->agency->forceFill(['currency' => 'EUR'])->save();
        $this->enEuros();
        $this->actingAsApi($this->bailleur->fresh());

        $finance = $this->getJson('/api/dashboard/owner')->assertOk()->json('data.finance');

        $this->assertSame('EUR', $finance['currency']);
        $this->assertEquals(1_000, $finance['cashflow_month']);
        $this->assertSame('XOF', $finance['other_currencies'][0]['currency']);
        $this->assertEquals(100_000, $finance['other_currencies'][0]['cashflow_month']);
    }

    public function test_la_console_ne_mele_pas_les_devises(): void
    {
        $this->apiActingAsRole('super_admin');
        $flux = fn (): array => app(PlatformMetricsSnapshotter::class)->flowsBetween(now()->subDays(30), now());
        $avant = $flux();
        $this->assertEquals(['gmv' => 100_000, 'fees' => 5_000], $avant);

        $this->enEuros();

        $this->assertEquals($avant + ['other_currencies' => [['currency' => 'EUR', 'gmv' => 1_000, 'fees' => 50]]], $flux());

        $revenu = $this->getJson('/api/admin/system/metrics')->assertOk()->json('data.revenue');
        $this->assertEquals([100_000, 100_000, 5_000, 0.05], [$revenu['collected_total'], $revenu['gmv_30d'], $revenu['platform_fees_30d'], $revenu['take_rate']]);
        $this->assertEquals([['currency' => 'EUR', 'collected_total' => 1_000, 'gmv_30d' => 1_000, 'platform_fees_30d' => 50]], $revenu['other_currencies']);

        $mois = $this->getJson('/api/admin/reports/month')->assertOk()->json('data');
        $this->assertSame(['100000.00', '5000.00'], [$mois['collected'], $mois['revenue']['commissions']]);
        $this->assertSame([['currency' => 'EUR', 'collected' => '1000.00', 'commissions' => '50.00']], $mois['other_currencies']);

        $ligne = collect($this->getJson('/api/admin/agencies?sort=-revenue_30d')->assertOk()->json('data'))->firstWhere('id', $this->agency->id);
        // P328.01 — la liste dit la devise de `revenue_30d` : sans elle, l'écran taisait les autres.
        $this->assertSame(['100000.00', 'XOF'], [$ligne['revenue_30d'], $ligne['currency']]);
        $this->assertSame([['currency' => 'EUR', 'revenue_30d' => '1000.00']], $ligne['other_currencies']);

        $sante = $this->getJson("/api/admin/agencies/{$this->agency->id}/health")->assertOk()->json('data');
        $this->assertEquals([100_000, 'XOF'], [$sante['revenue_30d'], $sante['currency']]);
        $argent = $this->getJson("/api/admin/agencies/{$this->agency->id}/money")->assertOk()->json('data');
        $this->assertSame(['100000.00', [['currency' => 'EUR', 'amount' => '1000.00']]], [$argent['payments_30d']['amount'], $argent['payments_30d']['other_currencies']]);
    }

    /** P328.01 (TCK-3794) — `GET /api/admin/agencies` : la devise de la ligne est celle de l'agence. */
    public function test_la_liste_des_agences_dit_la_devise_d_une_agence_en_euros(): void
    {
        $this->apiActingAsRole('super_admin');
        $this->agency->forceFill(['currency' => 'EUR'])->save();
        $this->enEuros();

        $ligne = collect($this->getJson('/api/admin/agencies')->assertOk()->json('data'))->firstWhere('id', $this->agency->id);

        $this->assertSame(['1000.00', 'EUR'], [$ligne['revenue_30d'], $ligne['currency']]);
        $this->assertSame([['currency' => 'XOF', 'revenue_30d' => '100000.00']], $ligne['other_currencies']);
    }
}
