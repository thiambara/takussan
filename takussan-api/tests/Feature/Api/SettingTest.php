<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Enums\SettingScope;
use App\Models\Setting;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class SettingTest extends TestCase
{
    use RefreshDatabase;

    /**
     * TCK-651 (ADR-0065) — la route brute règle la portée d'une agence ; le global se règle au catalogue
     * (`GenericSettingsCatalogueBypassTest`). ADR-0144 — c'est l'admin de l'agence qui la règle : le
     * super-admin n'y a plus de vue plateforme hors console (`SettingIndexAccessTest`).
     */
    public function test_agency_admin_can_manage_agency_settings(): void
    {
        $agency = Agency::factory()->create();
        $agencyAdmin = User::factory()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($agencyAdmin, 'agency_admin', $agency);

        Sanctum::actingAs($agencyAdmin);

        // TCK-964 (P47.04) — une ligne d'agence ne se pose que pour un réglage métier du catalogue.
        $response = $this->postJson('/api/settings', [
            'key' => 'lease.rent_review_max_pct',
            'value' => ['value' => 8],
            'scope' => SettingScope::Agency->value,
        ])->assertCreated()
            ->assertJsonPath('data.key', 'lease.rent_review_max_pct')
            ->assertJsonPath('data.scope_id', $agency->id);

        $settingId = $response->json('data.id');

        $this->putJson("/api/settings/{$settingId}", [
            'value' => ['value' => 9],
        ])->assertOk()
            ->assertJsonPath('data.value.value', 9);

        $this->getJson('/api/settings')
            ->assertOk()
            ->assertJsonCount(1, 'data');

        $this->deleteJson("/api/settings/{$settingId}")
            ->assertNoContent();
    }

    public function test_list_accepts_value_in_sparse_fieldset(): void
    {
        // Regression (review): the frontend admin UI requests
        // `fields[settings]=id,key,value,scope,...` — the `value` column
        // must be in the model's allowedFields list or spatie returns 400.
        $agency = Agency::factory()->create();
        $admin = User::factory()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($admin, 'agency_admin', $agency);

        Sanctum::actingAs($admin);

        Setting::query()->create(['key' => 'invoice_prefix', 'value' => ['name' => 'Takussan'], 'scope' => SettingScope::Agency, 'scope_id' => $agency->id]);

        $this->getJson('/api/settings?fields[settings]=id,key,value,scope,scope_id,updated_by_id,updated_at')
            ->assertOk()
            ->assertJsonPath('data.0.value.name', 'Takussan');
    }

    public function test_regular_agent_cannot_manage_settings(): void
    {
        $agency = Agency::factory()->create();
        $agent = User::factory()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($agent, 'agent', $agency);

        Sanctum::actingAs($agent);

        $this->postJson('/api/settings', [
            'key' => 'invoice_prefix',
            'value' => ['prefix' => 'INV-'],
            'scope' => SettingScope::Agency->value,
        ])->assertForbidden();
    }
}
