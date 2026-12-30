<?php

namespace Tests\Feature\Dashboard;

use App\Models\Customer;
use App\Models\Document;
use App\Models\Enums\DocumentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;

/**
 * Tests for GET /api/dashboard/tenant (TCK-032 P1).
 */
class DashboardTenantTest extends ApiTestCase
{
    use RefreshDatabase;

    public function test_tenant_without_profile_receives_empty_summary(): void
    {
        $this->apiActingAsRole('customer');
        $data = $this->apiGet('/api/dashboard/tenant')->assertOk()->json('data');

        $this->assertFalse($data['has_customer_profile']);
        $this->assertArrayNotHasKey('customer_id', $data);
        $this->assertSame(0, $data['leases']['active']);
    }

    /**
     * TCK-969 (P48.05) — le résumé réunit TOUTES les fiches du compte : il ne désigne plus la
     * première par un `customer_id`, ni en entier ni sous `fields[summary]`.
     */
    public function test_summary_names_no_single_customer(): void
    {
        $user = $this->apiActingAsRole('customer');
        Customer::factory()->count(2)->create(['user_id' => $user->id]);

        $data = $this->apiGet('/api/dashboard/tenant')->assertOk()->json('data');
        $this->assertTrue($data['has_customer_profile']);
        $this->assertArrayNotHasKey('customer_id', $data);

        $partiel = $this->apiGet('/api/dashboard/tenant?fields[summary]=leases')->assertOk()->json('data');
        $this->assertSame(['tenant_id', 'has_customer_profile', 'leases'], array_keys($partiel));
    }

    public function test_tenant_with_profile_receives_payments_and_lease(): void
    {
        $user = $this->apiActingAsRole('customer');
        $customer = Customer::factory()->create(['user_id' => $user->id]);

        $lease = Lease::factory()->active()->create([
            'tenant_id' => $customer->id,
        ]);

        // Next upcoming
        LeasePayment::factory()->create([
            'lease_id' => $lease->id,
            'payer_id' => $customer->id,
            'amount' => 80_000,
            'status' => PaymentStatus::Pending,
            'due_date' => now()->addDays(5)->toDateString(),
        ]);
        // Overdue
        LeasePayment::factory()->create([
            'lease_id' => $lease->id,
            'payer_id' => $customer->id,
            'amount' => 80_000,
            'status' => PaymentStatus::Late,
            'due_date' => now()->subDays(10)->toDateString(),
        ]);

        $data = $this->apiGet('/api/dashboard/tenant')->assertOk()->json('data');

        $this->assertTrue($data['has_customer_profile']);
        $this->assertSame(1, $data['leases']['active']);
        $this->assertNotNull($data['payments']['next_due']);
        $this->assertSame(1, $data['payments']['overdue_count']);
        // upcoming_30d = entries whose due_date is within [today, today+30d] — 1 matches.
        $this->assertGreaterThanOrEqual(1, count($data['payments']['upcoming_30d']));
    }

    /** TCK-4073 — le prochain loyer dit le même montant que la page « Paiements » : ce qu'il en reste. */
    public function test_le_prochain_loyer_regle_en_partie_dit_son_reste(): void
    {
        $user = $this->apiActingAsRole('customer');
        $fiche = Customer::factory()->create(['user_id' => $user->id]);
        LeasePayment::factory()->create([
            'lease_id' => Lease::factory()->active()->create(['tenant_id' => $fiche->id])->id, 'payer_id' => $fiche->id, 'payment_type' => 'rent',
            'amount' => 250_000, 'metadata' => ['paid_amount' => 100_000], 'status' => PaymentStatus::PartiallyPaid, 'due_date' => now()->addDays(5)->toDateString(),
        ]);

        $paiements = $this->apiGet('/api/dashboard/tenant')->assertOk()->json('data.payments');
        $resume = $this->apiGet('/api/me/rent-summary')->assertOk()->json('data');
        $this->assertEquals([150_000, 150_000, 150_000], [$paiements['next_due']['amount'], $paiements['upcoming_30d'][0]['amount'], $resume['next_rent']['amount']]);
    }

    /**
     * TCK-1001 (P48.04) — un bail en préavis (`terminating`) est encore en cours pour le
     * locataire (`Lease::scopeLocationsEnCours()`) : l'accueil le compte. Un bail
     * résilié, non.
     */
    public function test_lease_under_notice_counts_as_active(): void
    {
        $user = $this->apiActingAsRole('customer');
        $customer = Customer::factory()->create(['user_id' => $user->id]);
        Lease::factory()->create(['tenant_id' => $customer->id, 'status' => LeaseStatus::Terminating]);
        Lease::factory()->create(['tenant_id' => $customer->id, 'status' => LeaseStatus::Terminated]);

        $data = $this->apiGet('/api/dashboard/tenant')->assertOk()->json('data');

        $this->assertSame(1, $data['leases']['active']);
    }

    public function test_recent_documents_are_returned(): void
    {
        $user = $this->apiActingAsRole('customer');
        $customer = Customer::factory()->create(['user_id' => $user->id]);

        Document::factory()->create([
            'documentable_type' => Customer::class,
            'documentable_id' => $customer->id,
            'uploaded_by' => $user->id,
            'name' => 'contrat.pdf',
            'type' => DocumentType::LeaseContract,
        ]);

        $data = $this->apiGet('/api/dashboard/tenant')->assertOk()->json('data');

        $this->assertNotEmpty($data['documents']['recent']);
        $this->assertSame('contrat.pdf', $data['documents']['recent'][0]['name']);
    }

    /** P268.10 (TCK-3248) — deux baux en retard, en francs et en euros : deux impayés et deux pénalités, jamais leur somme. */
    public function test_overdue_and_late_fees_are_split_by_currency(): void
    {
        $user = $this->apiActingAsRole('customer');
        $enRetard = function (string $devise, int $montant, int $penalite) use ($user): void {
            $fiche = Customer::factory()->create(['user_id' => $user->id]);
            $bail = Lease::factory()->active()->create(['tenant_id' => $fiche->id, 'currency' => $devise]);
            LeasePayment::factory()->create([
                'lease_id' => $bail->id, 'payer_id' => $fiche->id, 'amount' => $montant, 'currency' => $devise,
                'status' => PaymentStatus::Late, 'due_date' => now()->subDays(10)->toDateString(),
                'late_fee_amount' => $penalite, 'late_fee_applied_at' => now()->subDays(5),
            ]);
        };

        // Rien qu'en euros : la devise est celle de ce qui est dû.
        $enRetard('EUR', 700, 70);
        $seul = $this->apiGet('/api/dashboard/tenant')->assertOk()->json('data.payments');
        $this->assertEquals(['EUR', 700, 70], [$seul['currency'], $seul['overdue_amount'], $seul['late_fees_outstanding_amount']]);
        $this->assertArrayNotHasKey('other_currencies', $seul);

        $enRetard('XOF', 50_000, 5_000);
        $deux = $this->apiGet('/api/dashboard/tenant')->assertOk()->json('data.payments');
        $this->assertEquals(['XOF', 50_000, 5_000], [$deux['currency'], $deux['overdue_amount'], $deux['late_fees_outstanding_amount']]);
        $this->assertSame([2, 2], [$deux['overdue_count'], $deux['late_fees_outstanding_count']]);
        $this->assertEquals([['currency' => 'EUR', 'overdue_amount' => 700, 'late_fees_outstanding_amount' => 70]], $deux['other_currencies']);

        $moi = $this->apiGet('/api/dashboard/me')->assertOk()->json('data.metrics');
        $this->assertEquals(['XOF', 50_000], [$moi['currency'], $moi['overdue_amount']]);
        $this->assertEquals([['currency' => 'EUR', 'overdue_amount' => 700]], $moi['other_currencies']);
    }
}
