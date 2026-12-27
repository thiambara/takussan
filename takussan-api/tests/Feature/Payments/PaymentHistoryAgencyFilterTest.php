<?php

namespace Tests\Feature\Payments;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3188 (P258.01) — `filter[agency_id]` : l'historique d'UNE agence, pour qui y lit les paiements
 * (403 sinon). L'administrateur de A, locataire et bailleur dans B, lisait ses loyers personnels dans
 * les encaissements et les impayés de A. Sans le filtre, « Mes paiements » garde sa lecture.
 */
class PaymentHistoryAgencyFilterTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const NOVEMBRE = 'filter[status]=paid&filter[paid_from]=2026-11-01&filter[paid_to]=2026-11-30';

    private Agency $a;

    private Agency $b;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-11-15 10:00:00');
        [$this->a, $this->b] = [Agency::factory()->create(), Agency::factory()->create()];
        $this->admin = $this->agencyAdmin($this->a);

        $this->echeance($this->bail($this->a, User::factory()->create()), 100_000, PaymentStatus::Paid);

        // Dans B, l'administrateur de A est locataire (un loyer payé, un en retard)…
        $soi = Customer::factory()->create(['agency_id' => $this->b->id, 'user_id' => $this->admin->id]);
        $loue = $this->bail($this->b, User::factory()->create(), $soi);
        $this->echeance($loue, 777_000, PaymentStatus::Paid);
        $this->echeance($loue, 888_000, PaymentStatus::Late);
    }

    /** P376.01 (TCK-4076) — « Mes paiements » du personnel qui loue un logement : ce qu'il paie, jamais les encaissements de A. */
    public function test_as_payer_ne_rend_que_ce_que_le_lecteur_paie_lui_meme(): void
    {
        $this->actingAsApi($this->admin);

        $this->assertEqualsCanonicalizing(
            [777_000, 888_000],
            array_map('intval', $this->getJson('/api/payments/history?filter[as_payer]=1')->assertOk()->json('data.*.amount')),
        );
        $this->assertCount(3, $this->getJson('/api/payments/history')->json('data'));

        $sienne = Invoice::factory()->create(['agency_id' => $this->b->id, 'customer_id' => Customer::query()->where('user_id', $this->admin->id)->value('id'), 'status' => 'sent']);
        Invoice::factory()->create(['agency_id' => $this->a->id, 'customer_id' => Customer::factory()->create(['agency_id' => $this->a->id])->id, 'status' => 'sent']);
        $this->assertSame([$sienne->id], $this->getJson('/api/invoices?filter[as_customer]=1')->assertOk()->json('data.*.id'));
    }

    private function bail(Agency $agency, User $landlord, ?Customer $tenant = null): Lease
    {
        $property = Property::factory()->create(['user_id' => $landlord->id, 'agency_id' => $agency->id]);

        return Lease::factory()->active()->create([
            'property_id' => $property->id, 'landlord_id' => $landlord->id, 'agency_id' => $agency->id,
            'tenant_id' => ($tenant ?? Customer::factory()->create(['agency_id' => $agency->id]))->id,
        ]);
    }

    private function echeance(Lease $lease, float $montant, PaymentStatus $statut): LeasePayment
    {
        return LeasePayment::factory()->create([
            'lease_id' => $lease->id, 'payer_id' => $lease->tenant_id, 'amount' => $montant, 'status' => $statut,
            'paid_at' => $statut === PaymentStatus::Paid ? '2026-11-04 09:00:00' : null,
            'due_date' => '2026-11-05', 'period_start' => '2026-11-01', 'period_end' => '2026-11-30',
            'late_fee_amount' => null,
        ]);
    }

    /** … puis bailleur d'un bien de B, loué à quelqu'un d'autre. */
    private function devenirBailleurDansB(): void
    {
        $this->admin->ownerProfiles()->create(['agency_id' => $this->b->id, 'status' => 'active']);
        $this->echeance($this->bail($this->b, $this->admin), 555_000, PaymentStatus::Paid);
    }

    private function lire(string $chemin): array
    {
        $profil = $this->admin->agencyAdminProfiles()->where('agency_id', $this->a->id)->firstOrFail();

        return $this->getJson($chemin, ['X-Profile-Id' => "agency_admin:{$profil->id}"])->assertOk()->json();
    }

    public function test_registre_et_tuile_sont_egaux_pour_un_administrateur_locataire_et_bailleur_ailleurs(): void
    {
        $this->devenirBailleurDansB();
        $this->actingAsApi($this->admin);

        $registre = $this->lire('/api/payments/history?'.self::NOVEMBRE."&filter[agency_id]={$this->a->id}")['meta']['totals'];
        $impayes = $this->lire("/api/payments/history?filter[days_late_min]=1&filter[agency_id]={$this->a->id}")['meta'];
        $synthese = $this->lire("/api/agencies/{$this->a->id}/finance/summary?period=2026-11")['data'];

        $this->assertEquals(100_000, $synthese['collected']['amount'], 'prémisse : la tuile ne compte que A');
        $this->assertEquals($synthese['collected']['amount'], $registre['paid_amount']);
        $this->assertSame($synthese['collected']['count'], $registre['count']);
        $this->assertSame($synthese['overdue']['count'], $impayes['total']);
    }

    public function test_sans_le_filtre_mes_paiements_garde_ses_lignes(): void
    {
        $this->actingAsApi($this->admin);

        $this->assertEquals(877_000, $this->lire('/api/payments/history?'.self::NOVEMBRE)['meta']['totals']['paid_amount']);
    }

    public function test_l_export_et_son_compte_suivent_l_agence(): void
    {
        $this->actingAsApi($this->admin);
        $requete = self::NOVEMBRE."&filter[agency_id]={$this->a->id}";

        $this->assertSame(1, $this->lire("/api/export/payment_history/count?{$requete}")['data']['count']);
        $corps = $this->get("/api/export/payment_history?format=csv&{$requete}")->assertOk()->streamedContent();
        $this->assertStringContainsString('100000', $corps);
        $this->assertStringNotContainsString('777000', $corps);
    }

    public function test_403_pour_qui_ne_lit_pas_les_paiements_de_l_agence(): void
    {
        $bailleur = User::factory()->withOwnerProfile($this->a)->create();
        $this->echeance($this->bail($this->a, $bailleur), 60_000, PaymentStatus::Paid);

        foreach ([$bailleur, User::factory()->create()] as $lecteur) {
            $this->actingAsApi($lecteur);
            $this->getJson("/api/payments/history?filter[agency_id]={$this->a->id}")->assertForbidden();
        }

        $this->actingAsApi($this->admin);
        $this->getJson("/api/payments/history?filter[agency_id]={$this->b->id}")->assertForbidden();
        $this->getJson('/api/export/payment_history?format=csv&filter[agency_id]='.$this->b->id)->assertForbidden();
        // Une agence inconnue ne se distingue pas d'une agence interdite.
        $this->getJson('/api/payments/history?filter[agency_id]=99999999')->assertForbidden();
        $this->getJson('/api/payments/history?filter[agency_id]=bof')->assertStatus(422);
    }

    public function test_l_agent_lit_les_paiements_de_son_agence(): void
    {
        $this->actingAsApi($this->agencyAgent($this->a));

        $this->getJson("/api/payments/history?filter[agency_id]={$this->a->id}")->assertOk()->assertJsonPath('meta.total', 1);
    }
}
