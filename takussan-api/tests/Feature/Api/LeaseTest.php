<?php

namespace Tests\Feature\Api;

use App\Models\Customer;
use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class LeaseTest extends TestCase
{
    use RefreshDatabase;

    public function test_landlord_can_create_lease(): void
    {
        $landlord = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $landlord->id]);
        // TCK-587 (B2) — le locataire doit être dans le périmètre du bailleur : un client de
        // fabrique appartient à un inconnu, et `LeaseService::create` refuse de le rattacher.
        $tenant = Customer::factory()->create(['added_by_id' => $landlord->id]);

        Sanctum::actingAs($landlord);

        $this->postJson('/api/leases', [
            'property_id' => $property->id,
            'tenant_id' => $tenant->id,
            'type' => 'residential_rent',
            'start_date' => now()->toDateString(),
            'end_date' => now()->addYear()->toDateString(),
            'monthly_rent' => 400000,
            'deposit_amount' => 800000,
            'currency' => 'XOF',
            'payment_day' => 5,
        ])->assertCreated()
            ->assertJsonPath('data.status', 'draft')
            ->assertJsonPath('data.type', 'residential_rent');

        $this->assertDatabaseCount('leases', 1);
    }

    /**
     * TCK-1240 (P114.01) — le formulaire de création envoie `special_conditions` ; sans règle dans
     * `StoreLeaseRequest`, `validated()` l'écartait et la ligne naissait à `NULL`.
     */
    public function test_create_lease_keeps_special_conditions(): void
    {
        [$landlord, $payload] = $this->leaseCreationPayload();
        Sanctum::actingAs($landlord);

        $this->postJson('/api/leases', $payload + [
            'terms' => 'Conditions générales',
            'special_conditions' => 'Animaux interdits',
        ])->assertCreated();

        $lease = Lease::query()->sole();
        $this->assertSame('Conditions générales', $lease->terms);
        $this->assertSame('Animaux interdits', $lease->special_conditions);
    }

    /** TCK-1240 (P114.01) — la borne est celle du schéma du front (`lib/schemas/lease.ts`, 5 000). */
    public function test_create_lease_refuses_special_conditions_beyond_5000_characters(): void
    {
        [$landlord, $payload] = $this->leaseCreationPayload();
        Sanctum::actingAs($landlord);

        $this->postJson('/api/leases', $payload + [
            'special_conditions' => str_repeat('a', 5001),
        ])->assertUnprocessable()->assertJsonValidationErrors('special_conditions');
    }

    /** P304.07 (TCK-3622) — un bail sans loyer réclamait 0 F chaque mois ; l'aperçu refuse comme la création. */
    #[TestWith(['residential_rent', 'monthly_rent', 0])]
    #[TestWith(['commercial_rent', 'monthly_rent', null])]
    #[TestWith(['sale', 'sale_price', 0])]
    #[TestWith(['sale', 'sale_price', null])]
    public function test_a_lease_without_a_positive_rent_or_price_is_refused(string $type, string $field, ?int $amount): void
    {
        [$landlord, $payload] = $this->leaseCreationPayload();
        Sanctum::actingAs($landlord);
        $body = ['type' => $type, $field => $amount] + $payload;

        foreach (['/api/leases', '/api/leases/contract-preview'] as $route) {
            $this->postJson($route, $body)->assertUnprocessable()->assertJsonValidationErrors($field)->assertJsonCount(1, 'errors');
        }
        $this->assertDatabaseCount('leases', 0);
    }

    /** Un bien loué à l'année n'a pas de loyer mensuel à reprendre : le loyer se saisit. */
    public function test_a_rent_the_property_cannot_supply_must_be_sent(): void
    {
        [$landlord, $payload] = $this->leaseCreationPayload();
        Property::query()->whereKey($payload['property_id'])->update(['contract_type' => 'rent', 'rent_period' => 'yearly', 'price' => 6_000_000]);
        Sanctum::actingAs($landlord);

        $this->postJson('/api/leases', array_diff_key($payload, ['monthly_rent' => 0]))->assertUnprocessable()->assertJsonValidationErrors('monthly_rent');
        $this->postJson('/api/leases', $payload)->assertCreated();
    }

    /** @return array{0: User, 1: array<string, mixed>} */
    private function leaseCreationPayload(): array
    {
        $landlord = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $landlord->id]);
        $tenant = Customer::factory()->create(['added_by_id' => $landlord->id]);

        return [$landlord, [
            'property_id' => $property->id,
            'tenant_id' => $tenant->id,
            'type' => 'residential_rent',
            'start_date' => now()->toDateString(),
            'monthly_rent' => 400000,
            'currency' => 'XOF',
        ]];
    }

    public function test_activate_and_terminate_lease(): void
    {
        $landlord = User::factory()->create();
        $lease = Lease::factory()->create(['landlord_id' => $landlord->id]);

        Sanctum::actingAs($landlord);

        // TCK-596 §4B (ADR-0042 §6) — la voie papier exige le contrat numérisé.
        Storage::fake(config('media-library.disk_name'));
        $this->post("/api/leases/{$lease->id}/activate", ['contract' => UploadedFile::fake()->create('bail.pdf', 120, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.status', 'active');

        $this->postJson("/api/leases/{$lease->id}/terminate", ['reason' => 'mutual agreement'])
            ->assertOk()
            ->assertJsonPath('data.status', 'terminated');
    }

    public function test_create_lease_payment_and_mark_paid(): void
    {
        $landlord = User::factory()->create();
        $lease = Lease::factory()->active()->create(['landlord_id' => $landlord->id]);

        Sanctum::actingAs($landlord);

        // TCK-1920 (P170.04) — un loyer naît de l'échéancier : la création à la main garde les charges.
        $response = $this->postJson("/api/leases/{$lease->id}/payments", [
            'amount' => 40000,
            'payment_type' => 'charges',
            'period_start' => '2026-01-01',
            'period_end' => '2026-01-31',
            'due_date' => '2026-01-05',
        ])->assertCreated()
            ->assertJsonPath('data.status', 'pending');

        $paymentId = $response->json('data.id');

        $this->postJson("/api/lease-payments/{$paymentId}/mark-paid")
            ->assertOk()
            ->assertJsonPath('data.status', 'paid');
    }

    /**
     * TCK-681 (P13.01) — un loyer reçu se règle par `mark-paid` sur l'échéance existante. La
     * création n'écrit qu'une échéance en attente : un `paid_at` qu'elle retirait en silence
     * laissait croire à l'écran qu'il venait d'enregistrer un paiement.
     */
    public function test_create_lease_payment_refuses_paid_at(): void
    {
        $landlord = User::factory()->create();
        $lease = Lease::factory()->active()->create(['landlord_id' => $landlord->id]);

        Sanctum::actingAs($landlord);

        $this->postJson("/api/leases/{$lease->id}/payments", [
            'amount' => 400000,
            'payment_type' => 'rent',
            'period_start' => '2026-01-01',
            'period_end' => '2026-01-31',
            'paid_at' => '2026-01-03',
        ])->assertUnprocessable()
            ->assertJsonValidationErrors('paid_at');

        $this->assertSame(0, $lease->payments()->count());
    }

    public function test_cannot_activate_already_active_lease(): void
    {
        $landlord = User::factory()->create();
        $lease = Lease::factory()->active()->create(['landlord_id' => $landlord->id]);

        Sanctum::actingAs($landlord);

        $this->post("/api/leases/{$lease->id}/activate", ['contract' => UploadedFile::fake()->create('bail.pdf', 120, 'application/pdf')], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonPath('code', 'lease.not_activatable');
    }

    public function test_end_date_before_start_date_returns_422(): void
    {
        $landlord = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $landlord->id]);
        $tenant = Customer::factory()->create();

        Sanctum::actingAs($landlord);

        $this->postJson('/api/leases', [
            'property_id' => $property->id,
            'tenant_id' => $tenant->id,
            'type' => 'residential_rent',
            'start_date' => now()->addYear()->toDateString(),
            'end_date' => now()->toDateString(),
            'monthly_rent' => 400000,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['end_date']);
    }

    public function test_invalid_payment_day_returns_422(): void
    {
        $landlord = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $landlord->id]);
        $tenant = Customer::factory()->create();

        Sanctum::actingAs($landlord);

        $this->postJson('/api/leases', [
            'property_id' => $property->id,
            'tenant_id' => $tenant->id,
            'type' => 'residential_rent',
            'start_date' => now()->toDateString(),
            'end_date' => now()->addYear()->toDateString(),
            'monthly_rent' => 400000,
            'payment_day' => 31,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['payment_day']);
    }

    /**
     * P46.04 (TCK-957) — une ligne ne se pose pas sur un bail qui n'est pas actif. Posée sur un
     * brouillon, elle tenait lieu d'échéancier à l'activation : le bail n'avait plus aucun loyer.
     */
    public function test_create_lease_payment_refuses_a_lease_that_is_not_active(): void
    {
        $landlord = User::factory()->create();
        $lease = Lease::factory()->create(['landlord_id' => $landlord->id, 'status' => LeaseStatus::Draft->value]);

        Sanctum::actingAs($landlord);

        $this->postJson("/api/leases/{$lease->id}/payments", [
            'amount' => 800000,
            'payment_type' => 'deposit',
            'period_start' => '2026-01-01',
            'period_end' => '2026-01-31',
        ])->assertUnprocessable()
            ->assertJsonPath('code', 'lease_payment.lease_not_active');

        $this->assertSame(0, $lease->payments()->count());
    }

    /** P46.04 (TCK-957) — le préavis court encore le loyer (`LeaseStatus::Terminating`). */
    public function test_create_lease_payment_accepts_a_lease_under_notice(): void
    {
        $landlord = User::factory()->create();
        $lease = Lease::factory()->create(['landlord_id' => $landlord->id, 'status' => LeaseStatus::Terminating->value]);

        Sanctum::actingAs($landlord);

        $this->postJson("/api/leases/{$lease->id}/payments", [
            'amount' => 50000,
            'payment_type' => 'charges',
            'period_start' => '2026-01-01',
            'period_end' => '2026-01-31',
        ])->assertCreated();
    }

    /** TCK-3017 — ex-LeaseRefundTest : résilier avant le terme écrit la ligne de pénalité. */
    public function test_early_termination_creates_penalty_payment(): void
    {
        $landlord = User::factory()->create();
        $lease = Lease::factory()->active()->withCollectedDeposit()->create([
            'landlord_id' => $landlord->id,
            'end_date' => now()->addMonths(6)->toDateString(),
            'monthly_rent' => 300000,
        ]);

        Sanctum::actingAs($landlord);

        $this->postJson("/api/leases/{$lease->id}/terminate", ['reason' => 'early exit'])
            ->assertOk()
            ->assertJsonPath('data.status', 'terminated');

        $this->assertDatabaseHas('lease_payments', [
            'lease_id' => $lease->id,
            'payment_type' => 'penalty',
        ]);
    }
}
