<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Enums\PropertyStatus;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\InteractsWithMeilisearch;
use Tests\TestCase;

class UserAdminTest extends TestCase
{
    // TCK-281 — `User` est desormais `Searchable` : cf. AgencyTest.
    use InteractsWithMeilisearch;
    use RefreshDatabase;

    private Agency $agency;

    /** ADR-0144 — `/api/users` est la liste de l'admin d'agence ; celle du super-admin est la console. */
    protected function createAdmin(): User
    {
        $this->agency = Agency::factory()->create();
        $admin = User::factory()->withTwoFactor()->create();
        $this->materializeRoleProfile($admin, 'agency_admin', $this->agency);

        return $admin;
    }

    public function test_admin_can_list_users(): void
    {
        $admin = $this->createAdmin();
        User::factory()->count(5)->create(['agency_id' => $this->agency->id]);

        $this->actingAsWithStepUp($admin);

        $this->getJson('/api/users')
            ->assertOk()
            ->assertJsonStructure(['data', 'meta' => ['total']]);
    }

    public function test_admin_can_search_users_by_name(): void
    {
        $admin = $this->createAdmin();
        User::factory()->create(['first_name' => 'Amadou', 'last_name' => 'Diop', 'agency_id' => $this->agency->id]);
        User::factory()->create(['first_name' => 'Fatou', 'last_name' => 'Sall', 'agency_id' => $this->agency->id]);
        $this->indexSearchable(User::class);

        $this->actingAsWithStepUp($admin);

        $this->getJson('/api/users?filter[search]=Amadou')
            ->assertOk()
            ->assertJsonPath('meta.total', 1);
    }

    public function test_non_admin_cannot_list_users(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/users')->assertForbidden();
    }

    // TCK-278 — Les endpoints POST /users/{user}/roles et
    // DELETE /users/{user}/roles/{role} ont été retirés en P3 (cf.
    // routes/api/users.php). L'assignation de rôle passe désormais par
    // `PUT /users/{user}/role` (UserRoleController), testé dans
    // UserRoleControllerTest.

    // TCK-600 (verif-600 m1) — `POST /users/{user}/block|activate` ont été retirés, pour tous les
    // rôles : `AccountBlockSingleRouteTest` ; bloquer et réactiver passent par la console.

    // TCK-600 — `DELETE /users/{user}` et `DELETE /auth/account` ont été retirés :
    // `Routes\RoutesEnDoubleRetireesTest` éprouve leur absence, `AdminUserLifecycleTest`
    // l'effacement par la console.

    public function test_unpublish_available_property(): void
    {
        $user = User::factory()->create();
        $property = Property::factory()->published()->create(['user_id' => $user->id]);

        Sanctum::actingAs($user);

        $this->postJson("/api/properties/{$property->id}/unpublish")
            ->assertOk()
            ->assertJsonPath('data.status', PropertyStatus::Draft->value);
    }

    public function test_cannot_unpublish_non_available_property(): void
    {
        $user = User::factory()->create();
        $property = Property::factory()->create([
            'user_id' => $user->id,
            'status' => PropertyStatus::Sold->value,
        ]);

        Sanctum::actingAs($user);

        $this->postJson("/api/properties/{$property->id}/unpublish")
            ->assertStatus(422);
    }

    public function test_record_view_on_property(): void
    {
        $user = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $user->id, 'views_count' => 0]);

        Sanctum::actingAs($user);

        $this->postJson("/api/properties/{$property->id}/view")
            ->assertOk()
            ->assertJsonPath('data.views_count', 1);
    }

    public function test_property_children_hierarchy(): void
    {
        $user = User::factory()->create();
        $parent = Property::factory()->create(['user_id' => $user->id]);
        Property::factory()->count(2)->create(['user_id' => $user->id, 'parent_id' => $parent->id]);

        Sanctum::actingAs($user);

        $this->getJson("/api/properties/{$parent->id}/children")
            ->assertOk()
            ->assertJsonCount(2, 'data');
    }
}
