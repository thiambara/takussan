<?php

namespace Tests\Feature\Lease;

use App\Models\Agency;
use App\Models\CommissionEntry;
use App\Models\Customer;
use App\Models\Enums\CommissionCancelReason;
use App\Models\Enums\CommissionEntryStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Commission\CommissionLedgerService;
use App\Services\Lease\EarlyTerminationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** TCK-4061 (angle 361) — ce qu'une vente signée puis annulée laisse derrière elle : la commission, le bien. */
class UneVenteAnnuleeTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agence;

    private User $bailleur;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agence = Agency::factory()->create();
        $this->bailleur = User::factory()->withOwnerProfile($this->agence)->create();
        $this->agent = User::factory()->withAgentProfile($this->agence)->create();
        AgentProfile::query()->where('user_id', $this->agent->id)->update(['commission_rate' => 50]);
    }

    /** @param  array<string, mixed>  $attributs */
    private function contrat(array $attributs = []): Lease
    {
        $bien = Property::factory()->published()->create([
            'user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id, 'contract_type' => ContractType::Sale,
        ]);

        return Lease::factory()->create($attributs + [
            'type' => LeaseType::Sale, 'status' => LeaseStatus::Active, 'sale_price' => 45_000_000, 'monthly_rent' => null, 'deposit_amount' => null,
            'property_id' => $bien->id, 'landlord_id' => $this->bailleur->id, 'agency_id' => $this->agence->id, 'agent_id' => $this->agent->id,
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id])->id,
            'commission_amount' => 2_000_000, 'start_date' => now()->toDateString(), 'end_date' => null,
        ]);
    }

    private function annuler(Lease $contrat): Lease
    {
        $service = app(EarlyTerminationService::class);
        $effet = $service->premiereDateDEffet($contrat);
        $service->request($contrat, $this->bailleur, ['effective_date' => $effet->toDateString()]);
        $this->travelTo($effet->addHours(10));

        return $service->confirm($contrat->refresh(), $this->bailleur);
    }

    private function relist(Lease $contrat, User $lecteur): bool
    {
        Sanctum::actingAs($lecteur);

        return $this->getJson("/api/leases/{$contrat->id}")->assertOk()->json('data.abilities.relist_property');
    }

    public function test_la_commission_encore_due_s_annule_avec_la_vente_et_la_payee_reste(): void
    {
        $registre = app(CommissionLedgerService::class);
        $vente = $this->contrat();
        $registre->generateFor($vente);
        $due = CommissionEntry::query()->where('lease_id', $vente->id)->sole();
        $payee = CommissionEntry::factory()->create([
            'lease_id' => $vente->id, 'agency_id' => $this->agence->id, 'status' => CommissionEntryStatus::Paid, 'paid_at' => now(),
        ]);

        $this->annuler($vente);

        $this->assertSame(CommissionEntryStatus::Cancelled, $due->refresh()->status);
        $this->assertSame(CommissionCancelReason::SaleCancelled, $due->cancel_reason_code);
        $this->assertSame($this->bailleur->id, $due->cancelled_by_id);
        $this->assertSame(CommissionEntryStatus::Paid, $payee->refresh()->status);
    }

    /** Une location résiliée garde sa commission : elle a été gagnée. */
    public function test_la_commission_d_une_location_resiliee_reste_due(): void
    {
        $bail = $this->contrat(['type' => LeaseType::ResidentialRent, 'sale_price' => null, 'monthly_rent' => 200_000]);
        app(CommissionLedgerService::class)->generateFor($bail);

        $this->annuler($bail);

        $this->assertSame(CommissionEntryStatus::Due, CommissionEntry::query()->where('lease_id', $bail->id)->sole()->status);
    }

    public function test_le_bien_reste_vendu_d_une_vente_annulee_se_signale_a_qui_le_gere(): void
    {
        $vente = $this->contrat();
        $vente->property->forceFill(['status' => PropertyStatus::Sold])->save();
        $this->assertFalse($this->relist($vente, $this->bailleur), 'la vente court encore');

        $this->annuler($vente);
        $this->assertTrue($this->relist($vente, $this->bailleur));

        $autre = $this->contrat(['property_id' => $vente->property_id]);
        $this->assertFalse($this->relist($vente, $this->bailleur), 'une autre vente l’a repris');
        $autre->forceFill(['status' => LeaseStatus::Draft])->save();
        $this->assertTrue($this->relist($vente, $this->bailleur));

        $vente->property->forceFill(['status' => PropertyStatus::Published])->save();
        $this->assertFalse($this->relist($vente, $this->bailleur));
    }
}
