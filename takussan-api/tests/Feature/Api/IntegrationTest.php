<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Integration;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\TestCase;

class IntegrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_agency_admin_can_manage_integrations(): void
    {
        $agency = Agency::factory()->create();
        $agencyAdmin = User::factory()->withTwoFactor()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($agencyAdmin, 'agency_admin', $agency);

        Sanctum::actingAs($agencyAdmin);

        $response = $this->postJson('/api/integrations', [
            'provider' => 'stripe',
            'credentials' => ['secret_key' => 'sk_test_123'],
            'is_active' => true,
        ])->assertCreated()
            ->assertJsonPath('data.provider', 'stripe')
            ->assertJsonPath('data.agency_id', $agency->id)
            ->assertJsonMissing(['data.credentials']);

        $integrationId = $response->json('data.id');

        $this->putJson("/api/integrations/{$integrationId}", [
            'is_active' => false,
        ])->assertOk()
            ->assertJsonPath('data.is_active', false);

        $this->getJson('/api/integrations')
            ->assertOk()
            ->assertJsonCount(1, 'data');

        $this->deleteJson("/api/integrations/{$integrationId}")
            ->assertNoContent();
    }

    public function test_test_endpoint_reports_ok_with_credentials(): void
    {
        $agency = Agency::factory()->create();
        $agencyAdmin = User::factory()->withTwoFactor()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($agencyAdmin, 'agency_admin', $agency);

        Sanctum::actingAs($agencyAdmin);

        // Create the integration through the public API so encryption/casts
        // use the same path as the UI — `test()` reads credentials back.
        $created = $this->postJson('/api/integrations', [
            'provider' => 'stripe',
            'credentials' => ['secret_key' => 'sk_live_abc'],
            'is_active' => true,
        ])->assertCreated();

        $integrationId = $created->json('data.id');

        $this->postJson("/api/integrations/{$integrationId}/test")
            ->assertOk()
            ->assertJsonPath('data.ok', true);
    }

    public function test_test_endpoint_reports_ko_when_inactive(): void
    {
        $agency = Agency::factory()->create();
        $agencyAdmin = User::factory()->withTwoFactor()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($agencyAdmin, 'agency_admin', $agency);

        $integration = Integration::factory()->create([
            // TCK-3450 — la fabrique tire aussi des clés hors du registre, dont le test est refusé.
            'provider' => 'stripe',
            'agency_id' => $agency->id,
            'is_active' => false,
        ]);

        Sanctum::actingAs($agencyAdmin);

        $this->postJson("/api/integrations/{$integration->id}/test")
            ->assertOk()
            ->assertJsonPath('data.ok', false);
    }

    public function test_list_accepts_metadata_in_sparse_fieldset(): void
    {
        // Regression (review): the admin UI requests
        // `fields[integrations]=...,metadata,...` — the column must be
        // in the allowedFields list (spatie throws 400 otherwise). Also
        // double-checks that `credentials` is never exposed by the resource.
        $agency = Agency::factory()->create();
        $agencyAdmin = User::factory()->withTwoFactor()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($agencyAdmin, 'agency_admin', $agency);

        Integration::factory()->create([
            'agency_id' => $agency->id,
            'metadata' => ['notes' => 'prod'],
        ]);

        Sanctum::actingAs($agencyAdmin);

        $this->getJson('/api/integrations?fields[integrations]=id,provider,agency_id,is_active,last_used_at,metadata,created_at,updated_at')
            ->assertOk()
            ->assertJsonPath('data.0.metadata.notes', 'prod')
            ->assertJsonMissing(['credentials']);
    }

    /**
     * TCK-078 regression: make sure credentials land as a proper array
     * round-trip (no double-encoded JSON string). The previous controller
     * called json_encode() before handing the value to the encrypted:array
     * cast, so reads returned a stringified JSON blob instead of the
     * original payload.
     */
    public function test_credentials_are_stored_as_array_and_decrypt_once(): void
    {
        $agency = Agency::factory()->create();
        $agencyAdmin = User::factory()->withTwoFactor()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($agencyAdmin, 'agency_admin', $agency);

        Sanctum::actingAs($agencyAdmin);

        $created = $this->postJson('/api/integrations', [
            'provider' => 'stripe',
            'credentials' => ['secret_key' => 'sk_live_xyz', 'webhook_secret' => 'whsec_test'],
            'is_active' => true,
        ])->assertCreated();

        $integrationId = $created->json('data.id');
        $integration = Integration::findOrFail($integrationId);

        // The cast must surface a PHP array, not a JSON-encoded string.
        $this->assertIsArray($integration->credentials);
        $this->assertSame('sk_live_xyz', $integration->credentials['secret_key']);
        $this->assertSame('whsec_test', $integration->credentials['webhook_secret']);

        // Also confirm the on-disk payload decrypts to exactly one layer
        // of JSON (array, not a string).
        $raw = DB::table('integrations')
            ->where('id', $integrationId)
            ->value('credentials');
        $decoded = json_decode(Crypt::decryptString($raw), true);
        $this->assertIsArray($decoded);
        $this->assertSame('sk_live_xyz', $decoded['secret_key']);
    }

    public function test_agency_admin_cannot_manage_other_agency_integrations(): void
    {
        $agency1 = Agency::factory()->create();
        $agency2 = Agency::factory()->create();

        $integration = Integration::factory()->create(['agency_id' => $agency1->id]);

        $agencyAdmin2 = User::factory()->withTwoFactor()->create(['agency_id' => $agency2->id]);
        $this->materializeRoleProfile($agencyAdmin2, 'agency_admin', $agency2);

        Sanctum::actingAs($agencyAdmin2);

        $this->getJson('/api/integrations')
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->putJson("/api/integrations/{$integration->id}", [
            'is_active' => false,
        ])->assertForbidden();

        $this->deleteJson("/api/integrations/{$integration->id}")
            ->assertForbidden();
    }

    /**
     * TCK-606 (O-5) — `agency_id` envoyé en CHAÎNE (`"5"`, la forme d'un corps JSON construit à la
     * main) : l'admin de B crée l'intégration de B (201), jamais celle de A (403).
     */
    public function test_agency_id_sent_as_a_string_is_compared_as_an_integer(): void
    {
        $agencyA = Agency::factory()->create();
        $agencyB = Agency::factory()->create();
        $admin = User::factory()->withTwoFactor()->create(['agency_id' => $agencyB->id]);
        $this->materializeRoleProfile($admin, 'agency_admin', $agencyB);
        Sanctum::actingAs($admin);

        $this->postJson('/api/integrations', [
            'provider' => 'stripe',
            'agency_id' => (string) $agencyA->id,
            'credentials' => ['secret_key' => 'sk_test_a'],
        ])->assertForbidden();

        $this->postJson('/api/integrations', [
            'provider' => 'stripe',
            'agency_id' => (string) $agencyB->id,
            'credentials' => ['secret_key' => 'sk_test_b'],
        ])->assertCreated()->assertJsonPath('data.agency_id', $agencyB->id);
    }

    /** TCK-3450 (P292.06) — le même refus chez l'agence ; elle lit, coupe et supprime encore sa ligne. */
    #[TestWith(['sms'])]
    #[TestWith(['mail'])]
    public function test_un_fournisseur_retire_ne_se_teste_ni_ne_se_configure(string $provider): void
    {
        $agency = Agency::factory()->create();
        $admin = User::factory()->withTwoFactor()->create(['agency_id' => $agency->id]);
        $this->materializeRoleProfile($admin, 'agency_admin', $agency);
        Sanctum::actingAs($admin);
        $attributs = ['agency_id' => $agency->id, 'is_active' => true, 'health_status' => 'healthy', 'last_used_at' => null];
        $retiree = Integration::factory()->create(['provider' => $provider, 'credentials' => ['api_key' => 'cle-ancienne']] + $attributs);
        $temoin = Integration::factory()->create(['provider' => 'sms_orange', 'credentials' => ['client_id' => 'id']] + $attributs);

        $lignes = collect($this->getJson('/api/integrations?fields[integrations]=id,provider,health_status')->assertOk()->json('data'))->keyBy('id');
        $this->assertSame('provider_retired', $lignes[$retiree->id]['health_status']);
        $this->assertSame('healthy', $lignes[$temoin->id]['health_status']);

        $this->postJson("/api/integrations/{$retiree->id}/test")
            ->assertUnprocessable()->assertJsonPath('code', 'integration.provider_retired');
        $this->patchJson("/api/integrations/{$retiree->id}", ['credentials' => ['api_key' => 'cle-neuve']])
            ->assertUnprocessable()->assertJsonPath('code', 'integration.provider_retired');
        $retiree->refresh();
        $this->assertSame(['api_key' => 'cle-ancienne'], $retiree->credentials);
        $this->assertNull($retiree->last_used_at);

        $this->patchJson("/api/integrations/{$retiree->id}", ['is_active' => false])
            ->assertOk()->assertJsonPath('data.is_active', false)->assertJsonPath('data.health_status', 'provider_retired');
        $this->deleteJson("/api/integrations/{$retiree->id}")->assertNoContent();

        $this->postJson("/api/integrations/{$temoin->id}/test")->assertOk()->assertJsonPath('data.ok', true);
        $this->patchJson("/api/integrations/{$temoin->id}", ['credentials' => ['client_id' => 'id-2']])->assertOk();
    }
}
