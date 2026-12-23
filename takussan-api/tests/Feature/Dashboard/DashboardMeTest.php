<?php

namespace Tests\Feature\Dashboard;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\ContractType;
use App\Models\Enums\RentPeriod;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;

/**
 * Tests for GET /api/dashboard/me — adaptive entry resolving role + payload (TCK-032 P1).
 */
class DashboardMeTest extends ApiTestCase
{
    use RefreshDatabase;

    /**
     * TCK-595 — un compte sans autre rôle est un client, fiche `Customer` ou non : il recevait 404 et
     * l'état vide générique.
     */
    public function test_an_account_with_no_other_role_resolves_to_tenant(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user, 'sanctum');

        $this->apiGet('/api/dashboard/me')
            ->assertOk()
            ->assertJsonPath('data.role', 'tenant')
            // Ex-`DashboardMeRoutingTest` (AC16) : sans fiche, la vue client se rend vide, pas en 404.
            ->assertJsonPath('data.metrics.has_customer_profile', false)
            ->assertJsonPath('data.metrics.visits_upcoming', []);
    }

    /**
     * TCK-595 AC7 (ex-`DashboardMeRoutingTest`, versé par TCK-3017) — l'hôte créé par « Publier » est admin d'une
     * agence `individual` : il atterrit sur la vue bailleur, pas sur le tableau de bord d'agence que
     * `docs/features.md` §2.5 réserve aux agences `standard`.
     */
    public function test_the_admin_of_an_individual_agency_lands_on_the_owner_view(): void
    {
        $this->apiActingAsRole('agency_admin', ['agency' => Agency::factory()->individual()->create()]);

        $this->apiGet('/api/dashboard/me')->assertOk()->assertJsonPath('data.role', 'owner');
    }

    /**
     * ADR-0144 — dans `/app`, le super-admin est jugé sur ses profils : le fabriquer « dans une agence » lui
     * donne un profil de bailleur, et c'est son profil d'ADMIN de l'agence qui l'y fait atterrir en agence.
     */
    public function test_super_admin_with_agency_resolves_to_agency(): void
    {
        $agency = Agency::factory()->create();
        $user = $this->apiActingAsRole('super_admin', ['agency' => $agency]);
        $this->materializeRoleProfile($user, 'agency_admin', $agency);

        $data = $this->apiGet('/api/dashboard/me')->assertOk()->json('data');

        $this->assertSame('agency_admin', $data['role']);
        $this->assertIsArray($data['metrics']);
        $this->assertContains('portfolio', $data['sections']);
    }

    public function test_agency_admin_resolves_to_agency_and_scoped_to_own_agency(): void
    {
        $agency = Agency::factory()->create();
        $other = Agency::factory()->create();

        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        Property::factory()->count(3)->create(['agency_id' => $agency->id]);
        Property::factory()->count(5)->create(['agency_id' => $other->id]);

        $data = $this->apiGet('/api/dashboard/me')->assertOk()->json('data');

        $this->assertSame('agency_admin', $data['role']);
        $this->assertSame(3, $data['metrics']['properties_total']);
    }

    public function test_agent_with_agency_resolves_to_agent(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agent', ['agency' => $agency]);

        $data = $this->apiGet('/api/dashboard/me')->assertOk()->json('data');

        $this->assertSame('agent', $data['role']);
        $this->assertArrayHasKey('pipeline_total', $data['metrics']);
        $this->assertArrayHasKey('tasks_open', $data['metrics']);
        $this->assertContains('pipeline', $data['sections']);
    }

    public function test_owner_role_resolves_to_owner(): void
    {
        $owner = $this->apiActingAsRole('owner');
        Property::factory()->count(2)->create(['user_id' => $owner->id]);

        $data = $this->apiGet('/api/dashboard/me')->assertOk()->json('data');

        $this->assertSame('owner', $data['role']);
        $this->assertSame(2, $data['metrics']['portfolio_total']);
    }

    /**
     * TCK-1259 (P127.01, TCK-1114) — rien à occuper n'est pas « tout est vacant » : sans bien
     * éligible, `/dashboard/me` rend `null`, comme `/dashboard/owner`, et la même valeur sinon.
     */
    public function test_owner_occupancy_is_null_without_an_eligible_property_like_dashboard_owner(): void
    {
        $owner = $this->apiActingAsRole('owner');

        $me = $this->apiGet('/api/dashboard/me')->assertOk()->json('data');
        $this->assertSame('owner', $me['role']);
        $this->assertArrayHasKey('occupancy_rate_percent', $me['metrics']);
        $this->assertNull($me['metrics']['occupancy_rate_percent']);
        $this->assertNull($this->apiGet('/api/dashboard/owner')->assertOk()->json('data.occupancy.rate_percent'));

        // Un bien éligible, sans bail : 0 %, et la même valeur sur les deux tableaux.
        Property::factory()->create([
            'user_id' => $owner->id, 'contract_type' => ContractType::Rent, 'rent_period' => RentPeriod::Monthly,
            'created_at' => now()->subDay(),
        ]);
        $owned = $this->apiGet('/api/dashboard/owner')->assertOk()->json('data.occupancy.rate_percent');
        $this->assertNotNull($owned);
        $this->assertEquals($owned, $this->apiGet('/api/dashboard/me')->assertOk()->json('data.metrics.occupancy_rate_percent'));
    }

    public function test_user_with_only_properties_resolves_to_owner(): void
    {
        $user = User::factory()->create();
        $this->actingAs($user, 'sanctum');

        Property::factory()->create(['user_id' => $user->id]);

        $data = $this->apiGet('/api/dashboard/me')->assertOk()->json('data');
        $this->assertSame('owner', $data['role']);
    }

    public function test_customer_role_resolves_to_tenant(): void
    {
        $user = $this->apiActingAsRole('customer');
        Customer::factory()->create(['user_id' => $user->id]);

        $data = $this->apiGet('/api/dashboard/me')->assertOk()->json('data');

        $this->assertSame('tenant', $data['role']);
        $this->assertContains('lease', $data['sections']);
    }

    public function test_priority_agent_wins_over_owner_when_user_has_both(): void
    {
        $agency = Agency::factory()->create();
        $user = $this->apiActingAsRole('agent', ['agency' => $agency]);

        // Add owner role + a property to the same user — agent should still win.
        $this->materializeRoleProfile($user, 'owner', $agency);
        Property::factory()->create(['user_id' => $user->id]);

        $data = $this->apiGet('/api/dashboard/me')->assertOk()->json('data');
        $this->assertSame('agent', $data['role']);
    }

    public function test_response_shape_matches_contract(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);

        $this->apiGet('/api/dashboard/me')->assertOk()->assertJsonStructure([
            'data' => [
                'role',
                'metrics',
                'sections',
            ],
        ]);
    }

    public function test_super_admin_without_agency_does_not_resolve_to_agency(): void
    {
        $user = User::factory()->create(['agency_id' => null]);
        $this->materializeRoleProfile($user, 'super_admin');
        $this->actingAs($user, 'sanctum');

        // No properties, no customer profile → the client view, never the agency one (TCK-595).
        $this->apiGet('/api/dashboard/me')->assertOk()->assertJsonPath('data.role', 'tenant');
    }

    public function test_lease_existing_tenant_with_payments_returns_metrics(): void
    {
        $user = $this->apiActingAsRole('customer');
        $customer = Customer::factory()->create(['user_id' => $user->id]);
        Lease::factory()->active()->create(['tenant_id' => $customer->id]);

        $data = $this->apiGet('/api/dashboard/me')->assertOk()->json('data');

        $this->assertSame('tenant', $data['role']);
        $this->assertTrue($data['metrics']['has_customer_profile']);
        $this->assertSame(1, $data['metrics']['leases_active']);
    }
}
