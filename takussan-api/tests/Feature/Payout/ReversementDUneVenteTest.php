<?php

namespace Tests\Feature\Payout;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\ContractType;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Models\Property;
use App\Models\User;
use App\Services\Lease\DepositRefundService;
use App\Services\Lease\EarlyTerminationService;
use App\Services\Payout\PiecesNonReversees;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P362.02 (TCK-4090 ; ADR-0174, point 6) — une vente conclue se reverse au vendeur : l'acompte et les parts du prix, à la commission
 * du contrat. Avant la conclusion l'argent est à l'acheteur, et une vente annulée après coup se reprend.
 */
class ReversementDUneVenteTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    private User $vendeur;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-12-10 10:00:00');
        $this->agence = $this->moneyAgency();
        $this->agence->forceFill(['commission_rate' => 10])->save();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->vendeur = $this->landlordOf($this->agence);
    }

    /** @param  array<string, mixed>  $attributs */
    private function vente(array $attributs = []): Lease
    {
        $bien = Property::factory()->published()->create(['user_id' => $this->vendeur->id, 'agency_id' => $this->agence->id, 'contract_type' => ContractType::Sale]);

        return Lease::factory()->create($attributs + [
            'type' => LeaseType::Sale, 'status' => LeaseStatus::Active, 'sale_price' => 45_000_000, 'commission_amount' => 2_000_000, 'commission_rate' => null,
            'monthly_rent' => null, 'deposit_amount' => null, 'property_id' => $bien->id, 'landlord_id' => $this->vendeur->id, 'agency_id' => $this->agence->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id])->id, 'start_date' => '2026-12-01', 'end_date' => null, 'currency' => 'XOF',
        ]);
    }

    private function part(Lease $vente, int $montant, LeasePaymentType $type = LeasePaymentType::SalePrice, bool $chezLui = false): LeasePayment
    {
        $ligne = LeasePayment::factory()->create([
            'lease_id' => $vente->id, 'payer_id' => $vente->tenant_id, 'payment_type' => $type, 'amount' => $montant, 'currency' => 'XOF',
            'status' => PaymentStatus::Paid, 'paid_at' => now(), 'transaction_id' => null,
        ]);
        $ligne->forceFill(['received_by_landlord' => $chezLui])->save();

        return $ligne;
    }

    private function statut(Lease $vente, PropertyStatus $statut): void
    {
        $vente->property->refresh()->forceFill(['status' => $statut])->save();
    }

    private function annuler(Lease $vente): Lease
    {
        $service = app(EarlyTerminationService::class);
        $effet = $service->premiereDateDEffet($vente->refresh());
        $service->request($vente, $this->admin, ['effective_date' => $effet->toDateString()]);
        $this->travelTo($effet->addHours(10));

        return $service->confirm($vente->refresh(), $this->admin);
    }

    /** @return array<string, mixed> */
    private function preparation(): array
    {
        return $this->actingAsApi($this->admin)->getJson("/api/payouts/preparation?landlord_id={$this->vendeur->id}&period_start=2026-12-01&period_end=2026-12-31")
            ->assertOk()->json('data');
    }

    /** @return array<string, mixed> */
    private function releve(string $mois = '2026-12'): array
    {
        return $this->actingAsApi($this->admin)->getJson("/api/owner-statements?landlord_id={$this->vendeur->id}&period={$mois}")->assertOk()->json('data');
    }

    /** @param  list<LeasePayment>  $pieces */
    private function reverser(array $pieces): TestResponse
    {
        return $this->actingAsApi($this->admin)->postJson('/api/payouts', [
            'landlord_id' => $this->vendeur->id, 'lease_payment_ids' => array_map(fn (LeasePayment $p) => $p->id, $pieces),
        ]);
    }

    public function test_une_vente_conclue_se_reverse_a_la_commission_du_contrat(): void
    {
        $vente = $this->vente();
        $acompte = $this->part($vente, 5_000_000, LeasePaymentType::Deposit);
        $solde = $this->part($vente, 40_000_000);

        $this->assertSame([], $this->preparation()['lines']['lease_payments'], 'pas conclue : l’argent est à l’acheteur');
        $this->reverser([$acompte])->assertStatus(422)->assertJsonValidationErrors('lease_payment_ids');
        $this->assertFalse(app(PiecesNonReversees::class)->existe($this->vendeur, $this->agence->id));

        $this->statut($vente, PropertyStatus::Sold);
        // 2 000 000 et non 10 % : le taux de gestion de l'agence n'est pas celui d'une vente.
        $this->assertEquals(['gross' => 45_000_000, 'commission' => 2_000_000, 'net' => 43_000_000], array_intersect_key($this->preparation()['totals'], ['gross' => 1, 'commission' => 1, 'net' => 1]));
        $this->assertSame(2, app(PiecesNonReversees::class)->compte($this->vendeur, $this->agence->id));
        $this->assertEquals([45_000_000, 43_000_000], [$this->releve()['totals']['gross'], $this->releve()['totals']['net']]);

        $id = $this->reverser([$acompte, $solde])->assertCreated()->json('data.id');
        $this->assertEquals([2_000_000, 43_000_000], [(float) Payout::query()->find($id)->commission_amount, (float) Payout::query()->find($id)->net_amount]);
        Payout::query()->whereKey($id)->update(['status' => 'completed', 'processed_at' => now()]);
        $this->assertEquals(2_000_000, $this->releve()['totals']['commission'], 'la copie du taux redonne la commission');
        $this->assertSame([], $this->preparation()['lines']['lease_payments']);
    }

    public function test_sans_commission_au_contrat_la_vente_n_en_porte_pas(): void
    {
        $vente = $this->vente(['commission_amount' => null]);
        $this->part($vente, 45_000_000);
        $this->statut($vente, PropertyStatus::Sold);

        $this->assertEquals(0, $this->preparation()['totals']['commission']);
    }

    public function test_un_reversement_prepare_ne_part_plus_si_la_vente_n_est_plus_conclue(): void
    {
        $vente = $this->vente();
        $part = $this->part($vente, 45_000_000);
        $this->statut($vente, PropertyStatus::Sold);
        $id = $this->reverser([$part])->assertCreated()->json('data.id');
        $this->statut($vente, PropertyStatus::Published);
        Payout::query()->whereKey($id)->update(['status' => 'pending', 'payout_method_id' => null]);

        $this->actingWithStepUp($this->agencyAdmin($this->agence));
        $this->postJson("/api/payouts/{$id}/mark-processed", ['payment_method' => 'cash', 'notes' => 'Remis en main propre'])->assertStatus(422)->assertJsonPath('code', 'payout.items_changed');
    }

    public function test_la_vente_annulee_apres_le_reversement_se_reprend_au_vendeur(): void
    {
        $vente = $this->vente();
        $part = $this->part($vente, 45_000_000);
        $this->statut($vente, PropertyStatus::Sold);
        $id = $this->reverser([$part])->assertCreated()->json('data.id');
        Payout::query()->whereKey($id)->update(['status' => 'completed', 'processed_at' => now()]);

        $this->annuler($vente);

        $reprise = DB::table('payout_clawbacks')->sole();
        $this->assertEquals([$id, 45_000_000, 2_000_000, 43_000_000], [$reprise->source_payout_id, (float) $reprise->refund_amount, (float) $reprise->commission_amount, (float) $reprise->amount]);
        $this->assertEquals(45_000_000, $this->releve()['totals']['gross'], 'le mois versé ne change pas');
        app(DepositRefundService::class)->refund($vente->refresh(), $this->admin, ['amount' => 45_000_000]);
        $this->assertSame(1, DB::table('payout_clawbacks')->count(), 'rendre à l’acheteur ne reprend pas deux fois');
    }

    public function test_le_prix_recu_par_le_vendeur_ne_se_reverse_pas_et_doit_la_commission(): void
    {
        $vente = $this->vente();
        $this->part($vente, 45_000_000, chezLui: true);
        $this->assertSame(0, DB::table('payout_clawbacks')->count(), 'pas conclue : rien n’est gagné');

        $this->statut($vente, PropertyStatus::Sold);
        $this->assertSame([], $this->preparation()['lines']['lease_payments']);
        $this->assertEquals(2_000_000, (float) DB::table('payout_clawbacks')->sole()->amount);
        $this->statut($vente, PropertyStatus::Published);
        $this->assertSame(0, DB::table('payout_clawbacks')->count());
        $this->statut($vente, PropertyStatus::Sold);

        // Annulée : la commission tombe, et c'est lui qui rend l'argent à l'acheteur.
        $this->annuler($vente);
        $this->assertSame(0, DB::table('payout_clawbacks')->count());
        $this->assertTrue($vente->refresh()->cautionChezLeBailleur());
    }

    public function test_l_agence_qui_rend_aussi_la_part_du_vendeur_la_lui_reprend(): void
    {
        $vente = $this->vente();
        $this->part($vente, 30_000_000);
        $sienne = $this->part($vente, 15_000_000, chezLui: true);
        $this->annuler($vente);

        $payout = app(DepositRefundService::class)->refund($vente->refresh(), $this->admin, ['amount' => 45_000_000])['payout'];
        $this->assertSame(0, DB::table('payout_clawbacks')->count(), 'rien n’est encore rendu à l’acheteur');
        Payout::query()->whereKey($payout->id)->update(['status' => 'pending']);
        $this->actingWithStepUp($this->agencyAdmin($this->agence));
        $this->postJson("/api/payouts/{$payout->id}/mark-processed", ['payment_method' => 'cash', 'notes' => 'Remis en main propre'])->assertOk();

        $reprise = DB::table('payout_clawbacks')->sole();
        $this->assertEquals([$sienne->id, $this->vendeur->id, 15_000_000, null], [$reprise->refunded_payment_id, $reprise->landlord_id, (float) $reprise->amount, $reprise->source_payout_id]);
    }
}
