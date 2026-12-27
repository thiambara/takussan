<?php

namespace Tests\Feature\Billing;

use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\AgencySubscriptionStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\InvoiceKind;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformPayoutStatus;
use App\Models\Integration;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Plan;
use App\Models\PlatformPayout;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\User;
use App\Services\Model\InvoiceService;
use App\Services\Payments\Dto\PaymentEvent;
use App\Services\Payments\Dto\WebhookAuthority;
use App\Services\Payments\PaymentGatewayService;
use App\Services\Payout\FacturesDuBailleur;
use App\Services\Reporting\PlatformMetricsSnapshotter;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\EncaissementsPlateforme;

/**
 * TCK-4098 (ADR-0039, amendement du 2026-12-27) — une facture payée en ligne à la plateforme est versée à l'agence comme un
 * loyer, commission comprise ; la commission se plafonne par paiement, au plan ou par dérogation.
 */
class CommissionPlafonneeEtFacturesDeLaPlateformeTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use EncaissementsPlateforme;
    use RefreshDatabase;

    private Agency $agence;

    private AgencySubscription $abonnement;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-10-05 08:00:00');
        $this->agence = $this->moneyAgency();
        $plan = Plan::query()->create([
            'code' => 'plan-4098', 'label' => 'Pro', 'monthly_price_xof' => 0, 'platform_fee_pct' => 5,
            'trial_days' => 0, 'limits' => [], 'is_active' => true, 'sort_order' => 0,
        ]);
        $this->abonnement = AgencySubscription::query()->create([
            'agency_id' => $this->agence->id, 'plan_id' => $plan->id, 'status' => AgencySubscriptionStatus::Active,
            'current_period_start' => now()->subMonth(), 'current_period_end' => now()->addMonth(),
        ]);
    }

    private function plafonner(?int $montant): void
    {
        $this->abonnement->plan->update(['platform_fee_cap_xof' => $montant]);
    }

    /** @param  array<string, mixed>  $champs */
    private function facture(int $total, array $champs = []): Invoice
    {
        return Invoice::factory()->create($champs + [
            'agency_id' => $this->agence->id,
            'customer_id' => Customer::factory()->create(['agency_id' => $this->agence->id])->id,
            'subtotal' => $total, 'tax_amount' => 0, 'total_amount' => $total, 'currency' => 'XOF',
            'status' => InvoiceStatus::Paid, 'paid_at' => '2026-09-15 10:00:00',
        ]);
    }

    private function loyer(int $montant, int $penalite = 0): LeasePayment
    {
        return $this->soldeParLaPlateforme(LeasePayment::factory()->create([
            'lease_id' => Lease::factory()->create(['agency_id' => $this->agence->id])->id,
            'amount' => $montant, 'status' => PaymentStatus::Paid, 'paid_at' => '2026-09-14 10:00:00', 'currency' => 'XOF',
            'late_fee_amount' => $penalite, 'late_fee_paid_at' => $penalite > 0 ? '2026-09-14 10:00:00' : null,
        ]), $penalite);
    }

    private function cloturer(): PlatformPayout
    {
        $this->actingAsRole('super_admin');
        $this->postJson('/api/admin/payouts/close-period', ['agency_id' => $this->agence->id, 'period_end' => '2026-09-30'])->assertCreated();

        return PlatformPayout::query()->where('agency_id', $this->agence->id)->where('status', PlatformPayoutStatus::Pending)->sole();
    }

    /** @return array{float, float, float} */
    private static function montants(PlatformPayout $reversement): array
    {
        return [(float) $reversement->gross_amount, (float) $reversement->platform_fee_amount, (float) $reversement->net_amount];
    }

    public function test_une_facture_payee_a_la_plateforme_est_versee_a_l_agence_moins_la_commission(): void
    {
        $facture = $this->soldeParLaPlateforme($this->facture(100_000));
        $this->soldeParLAgence($this->facture(30_000), $this->agence);
        $this->facture(40_000);
        $this->soldeParLaPlateforme($this->facture(50_000, ['kind' => InvoiceKind::CreditNote]));
        $this->loyer(200_000);

        $reversement = $this->cloturer();

        $this->assertSame([300_000.0, 15_000.0, 285_000.0], self::montants($reversement));
        $this->assertSame([$facture->id], $reversement->invoices()->pluck('id')->all());
        $lu = $this->getJson("/api/admin/payouts/{$reversement->id}")->assertOk()->json('data');
        $this->assertEquals(['count' => 1, 'gross' => 100_000, 'fees' => 5_000], $lu['breakdown']['invoice']);
        $this->assertSame(2, $lu['payments_count']);
        $ligne = collect($lu['payments'])->firstWhere('type', 'invoice');
        $this->assertSame([$facture->id, $facture->reference_number, '100000.00', '5000.00', '95000.00'], [$ligne['id'], $ligne['reference_number'], $ligne['gross'], $ligne['fee'], $ligne['net']]);
    }

    /** La clôture de toutes les agences trouve une agence qui n'a que des factures. */
    public function test_la_cloture_globale_prend_une_agence_qui_n_a_que_des_factures(): void
    {
        $this->soldeParLaPlateforme($this->facture(100_000));
        $this->actingAsRole('super_admin');
        $this->postJson('/api/admin/payouts/close-period', ['period_end' => '2026-09-30'])->assertCreated()->assertJsonPath('data.0.gross_amount', 100_000);
    }

    /** @return iterable<string, array{float, int|null, float}> */
    public static function commissions(): iterable
    {
        yield 'zéro' => [0, null, 0];
        yield 'sans plafond' => [5, null, 10_000];
        yield 'sous le plafond' => [5, 12_000, 10_000];
        yield 'au plafond' => [5, 3_000, 3_000];
    }

    #[DataProvider('commissions')]
    public function test_la_commission_se_regle_a_zero_et_s_arrete_au_plafond(float $taux, ?int $plafond, float $attendue): void
    {
        $this->abonnement->plan->update(['platform_fee_pct' => $taux, 'platform_fee_cap_xof' => $plafond]);
        $this->soldeParLaPlateforme($this->facture(200_000));

        $reversement = $this->cloturer();

        $this->assertSame([200_000.0, $attendue, 200_000.0 - $attendue], self::montants($reversement));
        $this->assertEquals($attendue, $this->getJson("/api/admin/payouts/{$reversement->id}")->json('data.breakdown.invoice.fees'));
    }

    /** Un seul paiement, un seul plafond : la pénalité n'a que ce que le loyer en laisse. Clôture, détail et rapport disent la même somme. */
    public function test_le_loyer_et_sa_penalite_partagent_un_plafond_et_chaque_lecture_dit_la_meme_commission(): void
    {
        $this->plafonner(6_000);
        $this->loyer(100_000, 40_000); // 5 000, puis 2 000 ramenés à 1 000
        $this->loyer(300_000);         // 15 000 ramenés à 6 000

        $reversement = $this->cloturer();

        $this->assertSame([440_000.0, 12_000.0, 428_000.0], self::montants($reversement));
        $lu = $this->getJson("/api/admin/payouts/{$reversement->id}")->json('data');
        $this->assertEquals(12_000, $lu['breakdown']['lease']['fees']);
        $this->assertEquals(12_000, array_sum(array_column($lu['payments'], 'fee')));
        $this->assertSame(12_000.0, app(PlatformMetricsSnapshotter::class)->flowsBetween(null, now())['fees']);
    }

    public function test_le_plafond_se_fige_au_paiement_et_ne_vaut_que_pour_le_franc_cfa(): void
    {
        $this->plafonner(1_000);
        $facture = $this->soldeParLaPlateforme($this->facture(100_000));
        $euros = $this->facture(5_000, ['currency' => Currency::EUR]);
        $this->plafonner(9_000);

        $this->assertSame([100_000.0, 1_000.0, 99_000.0], self::montants($this->cloturer()));
        $this->assertSame('1000.00', $facture->refresh()->platform_fee_cap_at_payment);
        $this->assertSame(['5.00', null], [$euros->refresh()->platform_fee_pct_at_payment, $euros->platform_fee_cap_at_payment]);
    }

    public function test_la_derogation_de_l_agence_passe_avant_le_plan(): void
    {
        $this->plafonner(1_000);
        $this->actingAsRole('super_admin');
        $url = "/api/admin/agencies/{$this->agence->id}/subscription/overrides";
        $this->patchJson($url, ['platform_fee_cap_xof' => 0])->assertUnprocessable()->assertJsonValidationErrors('platform_fee_cap_xof');
        $this->patchJson($url, ['platform_fee_cap_xof' => 4_000])->assertOk()
            ->assertJsonPath('data.platform_fee_cap_xof_override', 4_000)->assertJsonPath('data.effective_platform_fee_cap_xof', 4_000);

        $this->assertSame('4000.00', $this->facture(100_000)->refresh()->platform_fee_cap_at_payment);

        $this->patchJson($url, ['platform_fee_cap_xof' => null])->assertOk()->assertJsonPath('data.effective_platform_fee_cap_xof', 1_000);
        $this->patchJson("/api/admin/plans/{$this->abonnement->plan_id}", ['platform_fee_cap_xof' => null])->assertOk()->assertJsonPath('data.platform_fee_cap_xof', null);
        $this->assertNull($this->facture(100_000)->refresh()->platform_fee_cap_at_payment);
    }

    public function test_remise_a_payer_la_facture_perd_son_taux_et_son_plafond(): void
    {
        $this->plafonner(1_000);
        $facture = $this->facture(100_000, ['metadata' => ['gateway' => ['settled_by' => 'manual']]]);
        $this->assertSame('5.00', $facture->refresh()->platform_fee_pct_at_payment);

        app(InvoiceService::class)->reopen($facture, $this->agencyAdmin($this->agence), 'Chèque sans provision');

        $this->assertSame([null, null], [$facture->refresh()->platform_fee_pct_at_payment, $facture->platform_fee_cap_at_payment]);
    }

    private function rembourser(Invoice $facture, int $montant): void
    {
        $facture->refresh();
        app(PaymentGatewayService::class)->applyEventToMatchingPayment(new PaymentEvent(
            'wave', PaymentEvent::TYPE_REFUNDED, $facture->metadata['gateway']['settled_by'], ['amount' => (string) $montant, 'currency' => 'XOF'],
            WebhookAuthority::of(Integration::query()->findOrFail($facture->metadata['gateway']['integration_id'])),
        ));
    }

    public function test_remboursee_avant_le_versement_elle_le_bloque_et_se_recompte(): void
    {
        $facture = $this->soldeParLaPlateforme($this->facture(100_000));
        $reversement = $this->cloturer();
        $this->rembourser($facture, 40_000);

        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/payouts/{$reversement->id}/approve")->assertUnprocessable()->assertJsonPath('code', 'platform_payout.items_changed');
        $this->postJson("/api/admin/payouts/{$reversement->id}/cancel", ['reason' => 'Facture remboursée'])->assertOk();
        $this->assertNull($facture->refresh()->platform_payout_id);

        $this->assertSame([60_000.0, 3_000.0, 57_000.0], self::montants($this->cloturer()));
    }

    public function test_remboursee_apres_le_versement_l_agence_en_est_avisee(): void
    {
        $admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $this->agence->id]);
        $facture = $this->soldeParLaPlateforme($this->facture(100_000));
        $reversement = $this->cloturer();
        $reversement->forceFill(['status' => PlatformPayoutStatus::Paid])->save();

        $this->rembourser($facture, 40_000);

        $this->assertSame([['invoice', $facture->id]], array_map(fn (array $l) => [$l['payment_type'], $l['payment_id']], $reversement->refresh()->metadata['refunded_since_paid']));
        $this->assertTrue(AppNotification::query()->where('code', 'platform_payout.refunded_since_paid')->where('user_id', $admin->id)->exists());
    }

    /** L'argent de la plateforme arrive par son reversement : la facture ne se rapproche pas seule. */
    public function test_la_facture_encaissee_par_la_plateforme_ne_se_propose_pas_au_rapprochement(): void
    {
        $this->soldeParLaPlateforme($this->facture(100_000));
        $directe = $this->soldeParLAgence($this->facture(100_000), $this->agence);

        $this->assertSame([$directe->id], Invoice::query()->awaitingBankCredit($this->agence->id)->pluck('id')->all());
    }

    /** L'indemnité de départ payée à la plateforme attend son versement à l'agence, puis revient au bailleur. */
    public function test_la_part_du_bailleur_attend_le_versement_de_la_plateforme(): void
    {
        $this->plafonner(1_000);
        $bailleur = $this->landlordOf($this->agence);
        $bail = $this->leaseOf($this->agence, $bailleur, 10);
        $facture = $this->facture(400_000, ['invoiceable_type' => Lease::class, 'invoiceable_id' => $bail->id, 'status' => InvoiceStatus::Sent, 'paid_at' => null]);
        $bail->forceFill(['early_termination_invoice_id' => $facture->id])->save();
        $facture->update(['status' => InvoiceStatus::Paid, 'paid_at' => '2026-09-15 10:00:00']);
        $this->assertSame(FacturesDuBailleur::INDEMNITE, $facture->refresh()->landlord_share);
        $this->soldeParLaPlateforme($facture);
        $reversement = $this->cloturer();

        $admin = $this->agencyAdmin($this->agence);
        $preparation = fn (): array => $this->actingAsApi($admin)
            ->getJson("/api/payouts/preparation?landlord_id={$bailleur->id}&period_start=2026-09-01&period_end=2026-09-30")->assertOk()->json('data');
        $this->assertSame([], $preparation()['lines']['lease_invoices']);
        $this->assertSame([$facture->id], array_column($preparation()['awaiting_platform'], 'id'));

        $reversement->forceFill(['status' => PlatformPayoutStatus::Paid])->save();

        $lu = $preparation();
        $this->assertSame([], $lu['awaiting_platform']);
        $ligne = $lu['lines']['lease_invoices'][0];
        $this->assertEquals([$facture->id, true, 1_000, 399_000], [$ligne['id'], $ligne['settled_by_platform'], $ligne['platform_fee'], $ligne['agency_received']]);
        $this->assertEquals(1_000, $lu['totals']['platform_fee']);
    }

    /** TCK-4099 — le rapport de la plateforme compte ces factures comme la clôture : même jeu, mêmes montants. */
    public function test_le_rapport_de_la_plateforme_compte_les_factures_payees_en_ligne(): void
    {
        $this->plafonner(3_000);
        $this->loyer(20_000);
        $this->soldeParLaPlateforme($this->facture(100_000));
        $this->rembourser($this->soldeParLaPlateforme($this->facture(50_000)), 10_000);
        $this->soldeParLAgence($this->facture(30_000), $this->agence);
        $this->facture(40_000);
        $this->soldeParLaPlateforme($this->facture(50_000, ['kind' => InvoiceKind::CreditNote]));
        $this->soldeParLaPlateforme($this->facture(70_000, ['paid_at' => '2026-08-15 10:00:00']));

        $septembre = app(PlatformMetricsSnapshotter::class)->flowsBetween(now()->parse('2026-09-01'), now()->parse('2026-09-30 23:59:59'));
        // Loyer 20 000 (1 000) ; factures 100 000 (5 000, plafonnée à 3 000) et 40 000 gardés sur 50 000 (2 000).
        $this->assertSame([160_000.0, 6_000.0], [$septembre['gmv'], $septembre['fees']]);

        $this->soldeParLaPlateforme($this->facture(200, ['currency' => Currency::EUR]));
        $tout = app(PlatformMetricsSnapshotter::class)->flowsBetween(null, now());
        $this->assertSame([230_000.0, 9_000.0], [$tout['gmv'], $tout['fees']]);
        $this->assertEquals([['currency' => 'EUR', 'gmv' => 200, 'fees' => 10]], $tout['other_currencies']);
    }
}
