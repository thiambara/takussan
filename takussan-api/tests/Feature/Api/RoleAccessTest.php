<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;

/**
 * Role access matrix for protected admin endpoints (TCK-014 AC).
 *
 * Walks each protected endpoint with agency admin / agent / customer and confirms
 * the expected access pattern (grant vs 403).
 */
class RoleAccessTest extends ApiTestCase
{
    use RefreshDatabase;

    /** ADR-0144 — dans `/app`, l'admin, c'est l'admin d'agence : le super-admin n'y est plus que ses profils. */
    public function test_admin_can_access_users_list(): void
    {
        $this->apiActingAsRole('agency_admin');

        $this->apiGet('/api/users')->assertOk();
    }

    public function test_agent_cannot_access_users_list(): void
    {
        $this->apiActingAsRole('agent');

        $this->apiGet('/api/users')->assertForbidden();
    }

    public function test_customer_cannot_access_users_list(): void
    {
        $this->apiActingAsRole('customer');

        $this->apiGet('/api/users')->assertForbidden();
    }

    // TCK-600 (verif-600 m1) — `POST /users/{user}/block|activate` ont été retirés, pour tous les
    // rôles : `AccountBlockSingleRouteTest` ; bloquer et réactiver passent par la console.

    // TCK-600 — `DELETE /api/users/{user}` (effacement immédiat) est retiré, pour tous les rôles :
    // `Routes\RoutesEnDoubleRetireesTest` ; l'effacement passe par la console
    // (`AdminUserLifecycleTest`).

    public function test_agency_admin_can_set_user_role(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agency]);
        $target = User::factory()->create(['agency_id' => $agency->id]);

        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'agent'])
            ->assertOk();
    }

    public function test_agent_cannot_set_user_role(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('agent', ['agency' => $agency]);
        $target = User::factory()->create(['agency_id' => $agency->id]);

        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'customer'])
            ->assertForbidden();
    }

    public function test_customer_cannot_set_user_role(): void
    {
        $agency = Agency::factory()->create();
        $this->apiActingAsRole('customer', ['agency' => $agency]);
        $target = User::factory()->create(['agency_id' => $agency->id]);

        $this->apiPut("/api/users/{$target->id}/role", ['role' => 'agent'])
            ->assertForbidden();
    }
}
