<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Lease\EarlyTerminationService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class LeaseEarlyTerminationEndpointTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        // Listener notifies tenant + landlord (both Users in this scaffold);
        // fake the Notification facade so the listener doesn't try to write
        // to the missing `notifications` table.
        Notification::fake();
    }

    public function test_landlord_can_request_early_termination_with_valid_notice(): void
    {
        [$landlord, $lease] = $this->scaffold();
        Sanctum::actingAs($landlord);

        $effective = now()->addDays(45)->toDateString();

        $response = $this->postJson("/api/leases/{$lease->id}/early-termination", [
            'effective_date' => $effective,
            'reason' => 'Tenant relocation',
        ])->assertCreated();

        $this->assertSame(LeaseStatus::Terminating->value, $response->json('data.status'));
        $this->assertSame($effective, $response->json('data.early_termination_effective_date'));
        $this->assertNotNull($response->json('data.early_termination_invoice_id'));
        $this->assertEquals(800_000.0, (float) $response->json('data.early_termination_penalty_amount'));
    }

    public function test_request_returns_422_when_notice_too_short(): void
    {
        [$landlord, $lease] = $this->scaffold();
        Sanctum::actingAs($landlord);

        $this->postJson("/api/leases/{$lease->id}/early-termination", [
            'effective_date' => now()->addDays(10)->toDateString(),
        ])->assertStatus(422);
    }

    public function test_cancel_before_effective_date_reverts_to_active(): void
    {
        [$landlord, $lease] = $this->scaffold();
        Sanctum::actingAs($landlord);

        $this->postJson("/api/leases/{$lease->id}/early-termination", [
            'effective_date' => now()->addDays(45)->toDateString(),
        ])->assertCreated();

        $response = $this->deleteJson("/api/leases/{$lease->id}/early-termination")
            ->assertStatus(200);

        $this->assertSame(LeaseStatus::Active->value, $response->json('data.status'));
    }

    public function test_tenant_can_open_their_own_request_without_terminate_permission(): void
    {
        [, $lease, $tenantUser] = $this->scaffold();
        Sanctum::actingAs($tenantUser);

        $this->postJson("/api/leases/{$lease->id}/early-termination", [
            'effective_date' => now()->addDays(45)->toDateString(),
        ])->assertCreated();
    }

    public function test_stranger_cannot_request_early_termination(): void
    {
        [, $lease] = $this->scaffold();
        $stranger = User::factory()->create();
        Sanctum::actingAs($stranger);

        $this->postJson("/api/leases/{$lease->id}/early-termination", [
            'effective_date' => now()->addDays(45)->toDateString(),
        ])->assertStatus(403);
    }

    public function test_confirm_succeeds_when_paid_and_date_reached(): void
    {
        [$landlord, $lease] = $this->scaffold();
        Sanctum::actingAs($landlord);

        $this->postJson("/api/leases/{$lease->id}/early-termination", [
            'effective_date' => now()->addDays(45)->toDateString(),
        ])->assertCreated();

        $invoiceId = $lease->fresh()->early_termination_invoice_id;
        Invoice::find($invoiceId)->forceFill(['status' => InvoiceStatus::Paid])->save();

        Carbon::setTestNow(now()->addDays(46));
        try {
            $response = $this->postJson("/api/leases/{$lease->id}/early-termination/confirm")
                ->assertStatus(200);
            $this->assertSame(LeaseStatus::Terminated->value, $response->json('data.status'));
        } finally {
            Carbon::setTestNow();
        }
    }

    /**
     * TCK-3318 (P276.04 ; ADR-0033 § 8, amendement du 2026-12-23) — la résiliation anticipée est l'autre chemin de
     * `terminate`, celui qui calcule l'indemnité : le personnel l'engage et la confirme sous le même second facteur.
     */
    public function test_an_admin_without_two_factor_neither_requests_nor_confirms_but_may_cancel(): void
    {
        $lease = $this->agencyLease();
        $this->actingAsRole('agency_admin', ['agency' => $lease->agency] + self::WITHOUT_TWO_FACTOR);

        $this->request($lease)->assertForbidden()->assertJsonPath('code', 'two_factor_required');
        $this->assertSame(LeaseStatus::Active, $lease->fresh()->status);
        $this->assertSame(0, Invoice::query()->count());

        $this->engaged($lease);
        $this->postJson("/api/leases/{$lease->id}/early-termination/confirm")
            ->assertForbidden()->assertJsonPath('code', 'two_factor_required');
        $this->assertSame(LeaseStatus::Terminating, $lease->fresh()->status);

        // L'annulation rend le bail : elle n'engage rien.
        $this->deleteJson("/api/leases/{$lease->id}/early-termination")->assertOk();
    }

    public function test_an_admin_with_two_factor_requests_then_confirms(): void
    {
        $lease = $this->agencyLease();
        $this->actingAsRole('agency_admin', ['agency' => $lease->agency]);

        $this->request($lease)->assertCreated();
        $this->settleAndReachTheDate($lease);
        $this->postJson("/api/leases/{$lease->id}/early-termination/confirm")->assertOk()
            ->assertJsonPath('data.status', LeaseStatus::Terminated->value);
    }

    /** Un agent n'y est tenu que si son agence l'exige de l'équipe, comme pour `terminate`. */
    public function test_an_agent_follows_the_team_requirement(): void
    {
        $lease = $this->agencyLease();
        $this->actingAsRole('agent', ['agency' => $lease->agency] + self::WITHOUT_TWO_FACTOR);
        $this->request($lease)->assertCreated();

        $exigeante = $this->agencyLease();
        $exigeante->agency->forceFill(['settings' => ['require_team_two_factor' => true]])->save();
        $this->actingAsRole('agent', ['agency' => $exigeante->agency] + self::WITHOUT_TWO_FACTOR);
        $this->request($exigeante)->assertForbidden()->assertJsonPath('code', 'two_factor_required');
    }

    /**
     * Le locataire et le bailleur agissent comme PARTIE au bail : sans second facteur, y compris quand ils administrent
     * une autre agence. Le bailleur qui administre l'agence DU bail en est le personnel : il y est tenu.
     */
    public function test_the_parties_of_the_lease_are_not_asked_for_it(): void
    {
        [$landlord, $first, $tenant] = $this->scaffold();
        $second = $this->agencyLease($landlord);
        $third = $this->agencyLease($landlord);
        $third->tenant->forceFill(['user_id' => $tenant->id])->save();
        foreach ([$second, $third] as $lease) {
            OwnerProfile::factory()->create(['user_id' => $landlord->id, 'agency_id' => $lease->agency_id]);
        }
        foreach ([$landlord, $tenant] as $party) {
            AgencyAdminProfile::factory()->create(['user_id' => $party->id, 'agency_id' => Agency::factory()->create()->id]);
            $party->forceFill(self::WITHOUT_TWO_FACTOR)->save();
        }

        Sanctum::actingAs($landlord->fresh());
        $this->request($first)->assertCreated();
        $this->request($second)->assertCreated();
        Sanctum::actingAs($tenant->fresh());
        $this->request($third)->assertCreated();

        $this->settleAndReachTheDate($second);
        $this->settleAndReachTheDate($third);
        // Confirmer n'est pas un geste du locataire : son exemption s'arrête à son congé.
        $this->postJson("/api/leases/{$third->id}/early-termination/confirm")
            ->assertForbidden()->assertJsonPath('code', 'two_factor_required');
        Sanctum::actingAs($landlord->fresh());
        $this->postJson("/api/leases/{$second->id}/early-termination/confirm")->assertOk();

        AgencyAdminProfile::factory()->create(['user_id' => $landlord->id, 'agency_id' => $third->agency_id]);
        Sanctum::actingAs($landlord->fresh());
        $this->postJson("/api/leases/{$third->id}/early-termination/confirm")
            ->assertForbidden()->assertJsonPath('code', 'two_factor_required');
    }

    private const WITHOUT_TWO_FACTOR = ['two_factor_enabled' => false, 'two_factor_secret' => null];

    private function agencyLease(?User $landlord = null): Lease
    {
        [, $lease] = $this->scaffold();
        $agency = Agency::factory()->create();
        $lease->property->forceFill(['agency_id' => $agency->id])->save();
        $lease->forceFill(['agency_id' => $agency->id] + ($landlord ? ['landlord_id' => $landlord->id] : []))->save();

        return $lease->fresh();
    }

    private function request(Lease $lease): TestResponse
    {
        return $this->postJson("/api/leases/{$lease->id}/early-termination", ['effective_date' => now()->addDays(45)->toDateString()]);
    }

    /** Un bail déjà en résiliation, engagée par son bailleur. */
    private function engaged(Lease $lease): void
    {
        app(EarlyTerminationService::class)->request($lease->fresh(), $lease->landlord, ['effective_date' => now()->addDays(45)->toDateString()]);
    }

    private function settleAndReachTheDate(Lease $lease): void
    {
        Invoice::query()->findOrFail($lease->fresh()->early_termination_invoice_id)->forceFill(['status' => InvoiceStatus::Paid])->save();
        $lease->fresh()->forceFill(['early_termination_effective_date' => now()->toDateString()])->save();
    }

    /**
     * @return array{0: User, 1: Lease, 2: User}
     */
    private function scaffold(): array
    {
        $landlord = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $landlord->id]);
        $tenantUser = User::factory()->create();
        $tenant = Customer::factory()->create(['user_id' => $tenantUser->id]);

        $lease = Lease::factory()->active()->create([
            'landlord_id' => $landlord->id,
            'property_id' => $property->id,
            'tenant_id' => $tenant->id,
            'start_date' => now()->subMonths(6)->toDateString(),
            'end_date' => now()->addMonths(6)->toDateString(),
            'monthly_rent' => 400_000,
            'deposit_amount' => 800_000,
        ]);

        return [$landlord, $lease, $tenantUser];
    }
}
