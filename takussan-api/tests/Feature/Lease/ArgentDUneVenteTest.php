<?php

namespace Tests\Feature\Lease;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\ContractType;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use App\Services\Dashboard\PortfolioMetrics;
use App\Services\Dashboard\PortfolioScope;
use App\Services\Export\ExportDataService;
use App\Services\Lease\AnnulationDEncaissement;
use App\Services\Lease\DepositRefundService;
use App\Services\Lease\DepositRemaining;
use App\Services\Pdf\DocumentPdfService;
use App\Services\Reporting\AgingBalanceService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * TCK-4062 (ADR-0174, angle 362) — l'argent d'une vente : le prix s'encaisse et se suit, il est détenu pour l'acheteur jusqu'à la
 * conclusion, se rend en entier si la vente s'annule, et ne se dit ni caution ni loyer.
 */
class ArgentDUneVenteTest extends TestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $bailleur;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo('2026-12-20 10:00:00');
        $this->agence = Agency::factory()->create();
        $this->bailleur = User::factory()->withOwnerProfile($this->agence)->create();
        $this->admin = $this->agencyAdmin($this->agence);
        Sanctum::actingAs($this->bailleur);
    }

    /** @param  array<string, mixed>  $attributs */
    private function vente(array $attributs = []): Lease
    {
        $bien = Property::factory()->published()->create([
            'user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id, 'contract_type' => ContractType::Sale,
        ]);

        return Lease::factory()->create($attributs + [
            'type' => LeaseType::Sale, 'status' => LeaseStatus::Active, 'sale_price' => 45_000_000, 'monthly_rent' => null, 'deposit_amount' => null,
            'property_id' => $bien->id, 'landlord_id' => $this->bailleur->id, 'agency_id' => $this->agence->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id, 'user_id' => User::factory()->create()->id])->id,
            'start_date' => '2026-12-01', 'end_date' => null, 'currency' => 'XOF',
        ]);
    }

    private function acompte(Lease $vente, PaymentStatus $statut, float $montant = 5_000_000): LeasePayment
    {
        return LeasePayment::factory()->create([
            'lease_id' => $vente->id, 'payer_id' => $vente->tenant_id, 'payment_type' => LeasePaymentType::Deposit, 'amount' => $montant,
            'currency' => 'XOF', 'status' => $statut, 'paid_at' => $statut === PaymentStatus::Paid ? now() : null, 'transaction_id' => null,
        ]);
    }

    /** @param  array<string, mixed>  $extra */
    private function recevoir(Lease $vente, int $montant, array $extra = []): TestResponse
    {
        return $this->postJson("/api/leases/{$vente->id}/sale-payments", $extra + ['amount' => $montant, 'payment_method' => 'bank_transfer']);
    }

    /** @return array<string, mixed> */
    private function fiche(Lease $vente): array
    {
        return $this->getJson("/api/leases/{$vente->id}")->assertOk()->json('data');
    }

    public function test_une_part_du_prix_se_saisit_recue_et_la_fiche_dit_ce_qui_reste(): void
    {
        $vente = $this->vente(['deposit_amount' => 5_000_000]);
        $acompte = $this->acompte($vente, PaymentStatus::Pending);

        // L'acompte attendu a sa ligne : la saisie d'une part ne prend pas sa place.
        $this->assertEquals(['price' => 45_000_000, 'received' => 0, 'remaining' => 45_000_000, 'recordable' => 40_000_000], $this->fiche($vente)['sale_settlement']);
        $acompte->forceFill(['status' => PaymentStatus::Paid, 'paid_at' => now()])->save();

        $this->recevoir($vente, 30_000_000, ['paid_at' => '2026-12-18T09:00:00Z', 'transaction_id' => 'VIR-1'])->assertCreated()
            ->assertJsonPath('data.payment_type', 'sale_price')->assertJsonPath('data.status', 'paid');

        $part = $vente->payments()->where('payment_type', 'sale_price')->sole();
        $this->assertSame(['2026-12-18', '2026-12-18', 'VIR-1', $this->bailleur->id], [$part->paid_at->toDateString(), $part->period_start->toDateString(), $part->transaction_id, $part->collector_id]);
        $fiche = $this->fiche($vente);
        $this->assertEquals(['price' => 45_000_000, 'received' => 35_000_000, 'remaining' => 10_000_000, 'recordable' => 10_000_000], $fiche['sale_settlement']);
        $this->assertTrue($fiche['abilities']['record_sale_payment']);

        $this->recevoir($vente, 10_000_001)->assertStatus(422)->assertJsonPath('code', 'lease_payment.exceeds_sale_price');
        $this->recevoir($vente, 10_000_000)->assertCreated();
        $this->assertFalse($this->fiche($vente)['abilities']['record_sale_payment'], 'le prix est soldé');
    }

    public function test_seule_une_vente_signee_recoit_une_part_et_seul_qui_encaisse_la_saisit(): void
    {
        $brouillon = $this->vente(['status' => LeaseStatus::Draft]);
        $this->recevoir($brouillon, 1_000_000)->assertStatus(422)->assertJsonPath('code', 'lease_payment.lease_not_active');

        $location = $this->vente(['type' => LeaseType::ResidentialRent, 'sale_price' => null, 'monthly_rent' => 200_000]);
        $this->recevoir($location, 100_000)->assertStatus(422)->assertJsonPath('code', 'lease_payment.not_a_sale');
        $this->assertNull($this->fiche($location)['sale_settlement']);

        $vente = $this->vente();
        $this->recevoir($vente, 1_000_000, ['paid_at' => '2026-12-21T09:00:00Z'])->assertStatus(422)->assertJsonValidationErrors('paid_at');
        // La route des lignes à venir ne pose pas de prix : il resterait à payer, relancé et en retard.
        $this->postJson("/api/leases/{$vente->id}/payments", [
            'payment_type' => 'sale_price', 'amount' => 1_000_000, 'period_start' => '2026-12-20', 'period_end' => '2026-12-20',
        ])->assertStatus(422)->assertJsonValidationErrors('payment_type');

        Sanctum::actingAs($vente->tenant->user);
        $this->recevoir($vente, 1_000_000)->assertForbidden();
    }

    /** Détenu pour l'acheteur tant que la vente n'est pas conclue ; conclue, l'argent n'est plus une caution. */
    public function test_les_cautions_detenues_quittent_une_vente_conclue(): void
    {
        // Saisi par l'agence, qui le détient ; par le vendeur, il serait chez lui (ADR-0159).
        Sanctum::actingAs($this->admin);
        $vente = $this->vente(['deposit_amount' => 5_000_000]);
        $this->acompte($vente, PaymentStatus::Paid);
        $this->recevoir($vente, 10_000_000)->assertCreated();
        $location = $this->vente(['type' => LeaseType::ResidentialRent, 'sale_price' => null, 'monthly_rent' => 200_000, 'deposit_amount' => 400_000]);
        $this->acompte($location, PaymentStatus::Paid, 400_000);

        $this->assertSame([15_400_000.0, 15_400_000.0, 15_400_000.0], $this->detenues());

        $vente->property->forceFill(['status' => PropertyStatus::Sold])->save();
        $this->assertSame([400_000.0, 400_000.0, 400_000.0], $this->detenues());
    }

    /** @return list<float> le tableau de bord, la balance et l'export */
    private function detenues(): array
    {
        $lignes = app(ExportDataService::class)->deposits($this->admin)['rows'];

        return [
            app(PortfolioMetrics::class)->depositsHeldByCurrency(PortfolioScope::agency($this->agence->id))['XOF'] ?? 0.0,
            (float) app(AgingBalanceService::class)->depositsHeld($this->agence)['total'],
            (float) array_sum(array_column($lignes, 'held')),
        ];
    }

    public function test_une_vente_annulee_rend_tout_ce_que_l_acheteur_a_verse(): void
    {
        Sanctum::actingAs($this->admin);
        $vente = $this->vente();
        $this->recevoir($vente, 12_000_000)->assertCreated();
        $vente->forceFill(['status' => LeaseStatus::Terminated])->save();

        $this->assertSame(12_000_000.0, $vente->refresh()->deposit_remaining);
        $this->assertSame(12_000_000.0, (float) DB::table('leases')->where('id', $vente->id)->selectRaw(DepositRemaining::sql().' AS reste')->value('reste'));
        $this->assertTrue($this->fiche($vente)['abilities']['refund_deposit']);

        app(DepositRefundService::class)->refund($vente, $this->admin, ['amount' => 12_000_000]);
        $this->assertSame(0.0, $vente->refresh()->deposit_remaining);
        $this->assertSame('full', app(DepositRefundService::class)->state($vente)['state']);
    }

    /** TCK-4090 — reçu par le vendeur, le prix est chez lui : c'est lui qui le rend, pas l'agence. */
    public function test_le_prix_que_le_vendeur_a_recu_n_est_pas_a_rendre_par_l_agence(): void
    {
        $vente = $this->vente();
        $this->recevoir($vente, 12_000_000)->assertCreated();
        $vente->forceFill(['status' => LeaseStatus::Terminated])->save();

        Sanctum::actingAs($this->admin);
        $this->postJson("/api/leases/{$vente->id}/deposit-refund", ['amount' => 12_000_000])->assertStatus(422)->assertJsonPath('code', 'deposit_refund.held_by_landlord');
        $this->assertTrue(app(DepositRefundService::class)->state($vente->refresh())['held_by_landlord']);
    }

    public function test_une_part_saisie_par_erreur_s_annule_sans_rester_due(): void
    {
        $vente = $this->vente();
        $id = $this->recevoir($vente, 12_000_000)->json('data.id');

        app(AnnulationDEncaissement::class)->annuler(LeasePayment::query()->findOrFail($id), $this->admin, 'Saisie sur le mauvais contrat');

        $this->assertSame(PaymentStatus::Cancelled, LeasePayment::query()->findOrFail($id)->status);
        $this->assertEquals(0, $this->fiche($vente)['sale_settlement']['received']);
    }

    /** L'avis du vendeur disait « caution détenue jusqu'à la fin du bail » ; le reçu, « dépôt de garantie » et « locataire ». */
    public function test_ni_l_avis_ni_le_recu_d_une_vente_ne_parlent_de_caution(): void
    {
        // L'agence encaisse : le vendeur ne s'avise pas de son propre geste.
        Sanctum::actingAs($this->admin);
        $vente = $this->vente(['deposit_amount' => 5_000_000]);
        $acompte = $this->acompte($vente, PaymentStatus::Pending);
        $this->postJson("/api/lease-payments/{$acompte->id}/mark-paid")->assertOk();
        $part = $this->recevoir($vente, 1_000_000)->json('data.id');

        $codes = AppNotification::query()->where('user_id', $this->bailleur->id)->pluck('code')->map(fn ($c) => $c instanceof NotificationCode ? $c->value : $c)->all();
        $this->assertSame(['lease_payment.sale_received_landlord', 'lease_payment.sale_received_landlord'], $codes);

        foreach ([[$acompte->id, "Reçu d'acompte"], [$part, 'Reçu de paiement du prix']] as [$id, $titre]) {
            $rendu = $this->recu($vente, (int) $id);
            $this->assertStringContainsString($titre, $rendu);
            $this->assertStringContainsString('Acheteur', $rendu);
            foreach (['Dépôt de garantie', 'Locataire', 'bail', 'loyer'] as $mot) {
                $this->assertStringNotContainsString($mot, $rendu);
            }
        }
    }

    private string $rendu = '';

    private function recu(Lease $vente, int $id): string
    {
        $this->mock(DocumentPdfService::class, fn ($mock) => $mock->shouldReceive('stream')->andReturnUsing(function (string $vue, array $donnees) {
            $this->rendu = html_entity_decode(strip_tags(view()->make($vue, $donnees + ['generated_at' => now()])->renderSections()['content']), ENT_QUOTES);

            return response('pdf');
        }));
        $this->get("/api/leases/{$vente->id}/receipts/{$id}/pdf")->assertOk();

        return $this->rendu;
    }
}
