<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Address;
use App\Models\Agency;
use App\Models\Integration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * TCK-3076 (audit 13 § 9, décision 8a) — `GET admin/integrations` nomme l'agence de chaque intégration, son
 * environnement, rend les identifiants sous les champs du schéma (jamais une clé hors schéma, jamais une valeur
 * entière), se filtre par agence, fournisseur et état, et compte les échecs de toute la plateforme.
 */
class AdminIntegrationIndexTest extends TestCase
{
    use RefreshDatabase;

    private const SECRETS = [
        'client_id' => 'om-client-id-0042',
        'client_secret' => 'om-very-secret-7Q2F',
        'merchant_key' => 'Mk9z',
        'webhook_secret' => 'whsec-long-enough-9999',
        'api_key' => 'hors-schema-stockee-1234',
    ];

    private function orangeMoney(Agency $agency, array $extra = []): Integration
    {
        return Integration::factory()->create($extra + [
            'provider' => 'orange_money',
            'agency_id' => $agency->id,
            'credentials' => self::SECRETS,
            'metadata' => ['environment' => 'production'],
        ]);
    }

    public function test_each_integration_names_its_agency_and_environment_and_the_filter_keeps_one(): void
    {
        $this->actingAsRole('super_admin');
        $dakar = Agency::factory()->create(['name' => 'Dakar Immo']);
        Address::factory()->create(['addressable_type' => $dakar->getMorphClass(), 'addressable_id' => $dakar->id, 'city' => 'Dakar']);
        $thies = Agency::factory()->create(['name' => 'Thiès Properties']);
        $a = $this->orangeMoney($dakar);
        $b = $this->orangeMoney($thies, ['metadata' => ['environment' => 'staging-bizarre']]);

        $all = $this->getJson('/api/admin/integrations')->assertOk()->json();
        $rows = collect($all['data'])->keyBy('id');
        $this->assertSame(['id' => $dakar->id, 'name' => 'Dakar Immo', 'city' => 'Dakar'], $rows[$a->id]['agency']);
        $this->assertSame(['id' => $thies->id, 'name' => 'Thiès Properties', 'city' => null], $rows[$b->id]['agency']);
        $this->assertSame('production', $rows[$a->id]['environment']);
        // Une valeur hors de `sandbox|production` n'est pas rendue telle quelle.
        $this->assertNull($rows[$b->id]['environment']);
        $this->assertSame(2, $all['meta']['total']);

        $filtered = $this->getJson("/api/admin/integrations?filter[agency_id]={$dakar->id}")->assertOk();
        $filtered->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $a->id)->assertJsonPath('meta.total', 1);
    }

    public function test_masked_credentials_follow_the_schema_in_order_and_no_secret_reaches_the_response(): void
    {
        $this->actingAsRole('super_admin');
        $integration = $this->orangeMoney(Agency::factory()->create(['name' => 'Agence témoin']));

        foreach (['/api/admin/integrations', "/api/admin/integrations/{$integration->id}"] as $url) {
            $response = $this->getJson($url)->assertOk();
            $masked = $url === '/api/admin/integrations' ? $response->json('data.0.masked_credentials') : $response->json('data.masked_credentials');

            $this->assertSame(['client_id', 'client_secret', 'merchant_key', 'webhook_secret'], array_column($masked, 'field'));
            $this->assertSame(['Client ID', 'Client secret', 'Merchant key', 'Webhook secret'], array_column($masked, 'label'));
            $this->assertSame(['••••0042', '••••7Q2F', '••••', '••••9999'], array_column($masked, 'masked'));

            $body = $response->getContent();
            foreach (self::SECRETS as $key => $secret) {
                $this->assertStringNotContainsString($secret, $body, "{$key} en clair dans {$url}");
            }
            // La clé stockée hors schéma n'apparaît même pas par son nom.
            $this->assertStringNotContainsString('api_key', $body);
        }
    }

    public function test_a_missing_schema_field_is_rendered_null_and_the_patch_response_keeps_the_schema_shape(): void
    {
        $this->actingAsRole('super_admin');
        $integration = Integration::factory()->create([
            'provider' => 'wave',
            'agency_id' => null,
            'credentials' => ['api_key' => 'wave-secret-longer-1234'],
        ]);

        $this->getJson('/api/admin/integrations')
            ->assertOk()
            ->assertJsonPath('data.0.agency', null)
            ->assertJsonPath('data.0.masked_credentials.1.field', 'webhook_secret')
            ->assertJsonPath('data.0.masked_credentials.1.masked', null);

        $patch = $this->patchJson("/api/admin/integrations/{$integration->id}", [
            'credentials' => ['webhook_secret' => 'whsec-new-value-5678'],
        ])->assertOk()
            ->assertJsonPath('data.masked_credentials.1.masked', '••••5678');
        $this->assertStringNotContainsString('whsec-new-value-5678', $patch->getContent());
        $this->assertStringNotContainsString('wave-secret-longer-1234', $patch->getContent());
    }

    public function test_filters_by_provider_and_status_failing_first_and_failing_counted_across_the_platform(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['name' => 'Keur Immo']);
        $other = Agency::factory()->create(['name' => 'Aaa Immo']);
        $healthy = Integration::factory()->create(['provider' => 'wave', 'agency_id' => $other->id, 'health_status' => 'healthy']);
        $failing = Integration::factory()->create(['provider' => 'wave', 'agency_id' => $agency->id, 'health_status' => 'failed']);
        $disabled = Integration::factory()->create(['provider' => 'orange_money', 'agency_id' => $agency->id, 'is_active' => false, 'health_status' => 'failed']);

        $this->getJson('/api/admin/integrations')
            ->assertOk()
            ->assertJsonPath('data.0.id', $failing->id)
            ->assertJsonPath('data.1.id', $healthy->id)
            ->assertJsonPath('data.2.status', 'disabled')
            ->assertJsonPath('meta.failing', 1);

        $this->getJson('/api/admin/integrations?filter[provider]=orange_money')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $disabled->id);

        // `meta.failing` ignore les filtres : il porte le signe de l'onglet.
        $this->getJson("/api/admin/integrations?filter[agency_id]={$other->id}")
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('meta.failing', 1)->assertJsonPath('meta.total', 1);

        $this->getJson('/api/admin/integrations?filter[status]=disabled')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $disabled->id);

        $this->getJson('/api/admin/integrations?filter[status]=hacked')->assertStatus(422);
        $this->getJson('/api/admin/integrations?filter[agency_id]=abc')->assertStatus(422);
    }

    public function test_a_soft_deleted_agency_is_still_named(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create(['name' => 'Agence fermée']);
        $integration = $this->orangeMoney($agency);
        $agency->delete();

        $this->getJson('/api/admin/integrations')->assertOk()->assertJsonPath('data.0.agency.name', 'Agence fermée');
        $this->getJson("/api/admin/integrations/{$integration->id}")->assertOk()->assertJsonPath('data.agency.name', 'Agence fermée');
    }
}
