<?php

namespace Tests\Feature\Api;

use App\Models\Customer;
use App\Models\Enums\InventoryCondition;
use App\Models\Enums\InventoryStatus;
use App\Models\Enums\InventoryType;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class InventoryCreationTest extends TestCase
{
    use RefreshDatabase;

    public function test_landlord_creates_check_in_inventory_with_rooms_and_elements(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $tenant = Customer::factory()->create();
        $lease = Lease::factory()->create([
            'property_id' => $property->id,
            'landlord_id' => $owner->id,
            'tenant_id' => $tenant->id,
        ]);

        Sanctum::actingAs($owner);

        $payload = [
            'lease_id' => $lease->id,
            'type' => InventoryType::MoveIn->value,
            'general_condition' => InventoryCondition::Good->value,
            'rooms' => [
                [
                    'name' => 'Salon',
                    'condition' => 'good',
                    'elements' => [
                        ['label' => 'Canapé', 'state' => 'bon'],
                        ['label' => 'Table basse', 'state' => 'usé', 'notes' => 'griffures'],
                    ],
                ],
                [
                    'name' => 'Cuisine',
                    'condition' => 'fair',
                ],
            ],
            'notes' => 'État général correct.',
        ];

        $this->postJson('/api/inventories', $payload)
            ->assertCreated()
            ->assertJsonPath('data.type', InventoryType::MoveIn->value)
            ->assertJsonPath('data.status', InventoryStatus::Draft->value)
            ->assertJsonPath('data.rooms.0.elements.0.label', 'Canapé')
            ->assertJsonPath('data.rooms.0.elements.1.state', 'usé');
    }

    public function test_can_create_check_out_inventory(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $tenant = Customer::factory()->create();
        $lease = Lease::factory()->create([
            'property_id' => $property->id,
            'landlord_id' => $owner->id,
            'tenant_id' => $tenant->id,
        ]);

        Sanctum::actingAs($owner);

        $this->postJson('/api/inventories', [
            'lease_id' => $lease->id,
            'type' => InventoryType::MoveOut->value,
            'general_condition' => InventoryCondition::Fair->value,
            'rooms' => [
                ['name' => 'Salon', 'condition' => 'fair'],
            ],
        ])->assertCreated()
            ->assertJsonPath('data.type', InventoryType::MoveOut->value);
    }

    public function test_unauthorized_user_cannot_create_inventory(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $tenant = Customer::factory()->create();
        $lease = Lease::factory()->create([
            'property_id' => $property->id,
            'landlord_id' => $owner->id,
            'tenant_id' => $tenant->id,
        ]);

        Sanctum::actingAs(User::factory()->create());

        $this->postJson('/api/inventories', [
            'lease_id' => $lease->id,
            'type' => InventoryType::MoveIn->value,
            'general_condition' => InventoryCondition::Good->value,
            'rooms' => [['name' => 'Salon', 'condition' => 'good']],
        ])->assertForbidden();
    }

    /** TCK-2743 (lot 3) — la date d'un état des lieux, reçue avec décalage : l'instant désigné. */
    public function test_conducted_at_recu_avec_decalage_est_l_instant_designe(): void
    {
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $lease = Lease::factory()->create(['property_id' => $property->id, 'landlord_id' => $owner->id, 'tenant_id' => Customer::factory()->create()->id]);
        Sanctum::actingAs($owner);

        $id = $this->postJson('/api/inventories', [
            'lease_id' => $lease->id,
            'type' => InventoryType::MoveOut->value,
            'general_condition' => InventoryCondition::Fair->value,
            'conducted_at' => '2026-11-10T18:00:00+02:00',
            'rooms' => [['name' => 'Salon', 'condition' => 'fair']],
        ])->assertCreated()->json('data.id');

        $this->assertSame('2026-11-10 16:00:00', Inventory::query()->findOrFail($id)->getRawOriginal('conducted_at'));
    }

    /** TCK-4095 (P395.03) — un état des lieux se date du jour au plus tard : sa date ne se corrige plus ensuite. */
    public function test_un_etat_des_lieux_ne_se_date_pas_d_un_jour_a_venir(): void
    {
        $this->travelTo('2026-12-10 09:00:00');
        $owner = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $owner->id]);
        $lease = Lease::factory()->create(['property_id' => $property->id, 'landlord_id' => $owner->id, 'tenant_id' => Customer::factory()->create()->id]);
        Sanctum::actingAs($owner);
        $corps = [
            'lease_id' => $lease->id,
            'type' => InventoryType::MoveIn->value,
            'general_condition' => InventoryCondition::Good->value,
            'rooms' => [['name' => 'Salon', 'condition' => 'good']],
        ];

        $this->postJson('/api/inventories', [...$corps, 'conducted_at' => '2026-12-11T00:00:00Z'])
            ->assertStatus(422)->assertJsonValidationErrors(['conducted_at']);

        // Préparé le matin pour l'après-midi : le jour même reste admis.
        $this->postJson('/api/inventories', [...$corps, 'conducted_at' => '2026-12-10T17:00:00Z'])->assertCreated();
    }
}
