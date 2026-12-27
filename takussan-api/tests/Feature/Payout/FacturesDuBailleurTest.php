<?php

namespace Tests\Feature\Payout;

use App\Events\Payments\InvoiceSettledOnline;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Model\InvoiceService;
use App\Services\Payout\FacturesDuBailleur;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P355.01 et P355.04 (TCK-4053 ; ADR-0039, dernier amendement du 2026-12-26) — l'indemnité de départ réglée et la part
 * retenue sur la caution reviennent au bailleur : elles entrent une fois au relevé, à la préparation et au reversement.
 */
class FacturesDuBailleurTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    private User $bailleur;

    private Lease $bail;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-09-15 10:00:00');
        $this->agence = $this->moneyAgency();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->bailleur = $this->landlordOf($this->agence);
        $this->bail = $this->leaseOf($this->agence, $this->bailleur, 10);
        $this->bail->forceFill([
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id])->id,
            'monthly_rent' => 200_000, 'early_termination_penalty_months' => 2,
            'start_date' => '2026-01-01', 'end_date' => '2027-12-31',
        ])->save();
    }

    private function indemnite(): Invoice
    {
        $this->actingAsApi($this->bailleur)->postJson("/api/leases/{$this->bail->id}/early-termination", ['effective_date' => '2026-11-15'])->assertCreated();

        return Invoice::query()->findOrFail($this->bail->refresh()->early_termination_invoice_id);
    }

    private function retenue(): Invoice
    {
        $this->bail->forceFill(['deposit_amount' => 400_000, 'status' => LeaseStatus::Terminated])->save();
        $this->leasePayment($this->bail, 400_000, LeasePaymentType::Deposit, '2026-08-02 10:00:00');
        $this->actingAsApi($this->admin)->postJson("/api/leases/{$this->bail->id}/deposit-refund", ['amount' => 100_000, 'reason' => 'Peinture'])->assertCreated();

        return Invoice::query()->where('invoiceable_id', $this->bail->id)->sole();
    }

    private function regler(Invoice $facture): void
    {
        $this->actingAsApi($this->admin)->postJson("/api/invoices/{$facture->id}/mark-paid", ['payment_method' => 'cash'])->assertOk();
    }

    /** @return array<string, mixed> */
    private function preparation(): array
    {
        return $this->actingAsApi($this->admin)
            ->getJson("/api/payouts/preparation?landlord_id={$this->bailleur->id}&period_start=2026-09-01&period_end=2026-09-30")->assertOk()->json('data');
    }

    /** @return array<string, mixed> */
    private function releve(): array
    {
        return $this->actingAsApi($this->bailleur)->getJson('/api/owner-statements?period=2026-09')->assertOk()->json('data');
    }

    /** @return iterable<string, array{string, int, int}> */
    public static function parts(): iterable
    {
        yield 'indemnité de départ, au taux du bail' => ['exit_penalty', 400_000, 360_000];
        yield 'part retenue sur la caution, sans commission' => ['deposit_retention', 300_000, 300_000];
    }

    #[DataProvider('parts')]
    public function test_reglee_elle_entre_une_fois_au_releve_et_au_reversement(string $nature, int $brut, int $net): void
    {
        $facture = $nature === FacturesDuBailleur::INDEMNITE ? $this->indemnite() : $this->retenue();
        $this->assertSame([], $this->preparation()['lines']['lease_invoices']);
        $this->regler($facture);

        foreach ([$this->preparation(), $this->releve()] as $lu) {
            $this->assertSame([$brut, $net], [(int) $lu['totals']['gross'], (int) $lu['totals']['net']]);
            $this->assertSame([[$facture->id, $nature]], array_map(fn (array $l): array => [$l['id'], $l['payment_type']], $lu['lines']['lease_invoices']));
        }

        $this->actingWithStepUp($this->admin);
        $id = $this->postJson('/api/payouts', ['landlord_id' => $this->bailleur->id, 'invoice_ids' => [$facture->id]])
            ->assertCreated()->assertJsonPath('data.net_amount', $net)->json('data.id');
        $this->assertSame($id, (int) $facture->refresh()->landlord_payout_id);
        $this->assertSame([], $this->preparation()['lines']['lease_invoices']);
        $this->assertSame($net, (int) $this->releve()['totals']['net']);

        $this->actingWithStepUp($this->admin);
        $this->postJson('/api/payouts', ['landlord_id' => $this->bailleur->id, 'invoice_ids' => [$facture->id]])
            ->assertStatus(409)->assertJsonPath('code', 'payout.already_paid_out');
        // Reversée, elle ne se remet pas à payer.
        $this->postJson("/api/invoices/{$facture->id}/reopen", ['reason' => 'Erreur'])->assertStatus(422)->assertJsonPath('code', 'invoice.reopen_paid_out');

        $this->postJson("/api/payouts/{$id}/cancel", ['reason' => 'Erreur'])->assertOk();
        $this->assertSame([$facture->id], array_column($this->preparation()['lines']['lease_invoices'], 'id'));
    }

    public function test_le_bailleur_est_averti_du_reglement_de_l_indemnite_sauf_s_il_en_est_l_auteur(): void
    {
        $facture = $this->indemnite();
        $this->regler($facture);

        $avis = AppNotification::query()->where('code', 'lease.exit_penalty_received_landlord')->sole();
        $this->assertSame($this->bailleur->id, $avis->user_id);
        $this->assertSame('400000.00', $avis->params['amount']['amount']);

        // La remettre à payer puis la noter lui-même ne lui écrit pas de second avis.
        app(InvoiceService::class)->reopen($facture, $this->admin, 'Erreur');
        // TCK-4090 (P355.08) — l'avis « réglée » était faux : il est démenti.
        $dementi = AppNotification::query()->where('code', 'lease_payment.annulled_landlord')->sole();
        $this->assertSame([$this->bailleur->id, '400000.00'], [$dementi->user_id, $dementi->params['amount']['amount']]);
        app(InvoiceService::class)->markPaid($facture->refresh(), par: $this->bailleur);
        $this->assertSame(1, AppNotification::query()->where('code', 'lease.exit_penalty_received_landlord')->count());
        // Réglée en ligne : le même avis.
        event(new InvoiceSettledOnline($facture->id));
        $this->assertSame(2, AppNotification::query()->where('code', 'lease.exit_penalty_received_landlord')->count());
    }

    public function test_reglee_avant_la_mise_en_service_elle_est_listee_et_ne_se_reverse_pas(): void
    {
        $facture = $this->indemnite();
        DB::table('invoices')->where('id', $facture->id)->update(['status' => InvoiceStatus::Paid->value, 'paid_at' => '2026-09-10 10:00:00']);

        $this->assertSame([], $this->preparation()['lines']['lease_invoices']);
        $this->assertSame(0, (int) $this->releve()['totals']['gross']);
        $this->artisan('payouts:list-landlord-invoices')->expectsOutputToContain('1 facture(s)')->assertSuccessful();
        $this->assertSame([$facture->id], FacturesDuBailleur::dAvant()->pluck('id')->all());

        $this->regler($this->autreIndemnite());
        $this->assertSame([$facture->id], FacturesDuBailleur::dAvant()->pluck('id')->all());
    }

    private function autreIndemnite(): Invoice
    {
        $this->bail = $this->leaseOf($this->agence, $this->bailleur, 10);
        $this->bail->forceFill([
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id])->id, 'monthly_rent' => 100_000,
            'early_termination_penalty_months' => 1, 'start_date' => '2026-01-01', 'end_date' => '2027-12-31',
        ])->save();

        return $this->indemnite();
    }

    public function test_remise_a_payer_elle_quitte_le_releve(): void
    {
        $facture = $this->indemnite();
        $this->regler($facture);
        $this->actingAsApi($this->admin)->postJson("/api/invoices/{$facture->id}/reopen", ['reason' => 'Erreur de saisie'])->assertOk();

        $this->assertSame([], $this->preparation()['lines']['lease_invoices']);
        $this->assertNull($facture->refresh()->landlord_share);
    }

    public function test_la_part_retenue_quitte_les_cautions_detenues_quand_sa_facture_est_reglee(): void
    {
        $facture = $this->retenue();
        $detenues = fn (): float => (float) $this->actingAsApi($this->admin)->getJson('/api/dashboard/agency')->assertOk()->json('data.finance.deposits_held');
        $rapport = fn (): float => (float) $this->actingAsApi($this->admin)->getJson("/api/agencies/{$this->agence->id}/finance/aging")->assertOk()->json('data.deposits_held.total');
        $this->assertSame([400_000.0, 400_000.0], [$detenues(), $rapport()]);

        // Les 100 000 rendus : le reversement au locataire est versé.
        LeasePayment::query()->where('payment_type', LeasePaymentType::DepositRefund)->update(['status' => PaymentStatus::Paid, 'paid_at' => now()]);
        $this->assertSame([300_000.0, 300_000.0], [$detenues(), $rapport()]);
        $this->regler($facture);
        $this->assertSame([0.0, 0.0], [$detenues(), $rapport()]);
    }

    public function test_le_client_ordinaire_et_une_autre_facture_du_bail_n_y_entrent_pas(): void
    {
        $autre = Invoice::factory()->create([
            'agency_id' => $this->agence->id, 'invoiceable_type' => Lease::class, 'invoiceable_id' => $this->bail->id,
            'customer_id' => $this->bail->tenant_id, 'status' => InvoiceStatus::Sent, 'total_amount' => 50_000,
        ]);
        $this->regler($autre);

        $this->assertNull($autre->refresh()->landlord_share);
        $this->assertSame([], $this->preparation()['lines']['lease_invoices']);
        $this->actingWithStepUp($this->admin);
        $this->postJson('/api/payouts', ['landlord_id' => $this->bailleur->id, 'invoice_ids' => [$autre->id]])
            ->assertStatus(422)->assertJsonValidationErrors('invoice_ids');
    }

    public function test_le_releve_du_mois_part_au_bailleur_dont_c_est_la_seule_somme(): void
    {
        $this->regler($this->retenue());

        $this->artisan('payouts:send-owner-statements', ['--period' => '2026-09'])->assertSuccessful();
        $this->assertSame(1, AppNotification::query()->where('code', 'owner_statement.available')->where('user_id', $this->bailleur->id)->count());
    }
}
