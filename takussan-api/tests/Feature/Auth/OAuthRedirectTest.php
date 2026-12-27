<?php

namespace Tests\Feature\Auth;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Cache;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class OAuthRedirectTest extends TestCase
{
    use RefreshDatabase;

    #[DataProvider('providerDataProvider')]
    public function test_redirect_returns_provider_url_and_stores_state(string $provider): void
    {
        $this->configureProvider($provider);

        $response = $this->getJson("/api/auth/oauth/{$provider}/redirect");

        $response->assertStatus(200)
            ->assertJsonStructure(['data' => ['redirect_url']]);

        $url = $response->json('data.redirect_url');
        $this->assertStringContainsString('test-client-id', $url);

        parse_str(parse_url($url, PHP_URL_QUERY) ?? '', $params);
        $this->assertArrayHasKey('state', $params);
        $this->assertNotNull(Cache::get('oauth_state:'.$params['state']));
    }

    public function test_unknown_provider_returns_404(): void
    {
        $this->getJson('/api/auth/oauth/twitter/redirect')->assertStatus(404);
    }

    public function test_provider_index_exposes_only_configured_providers(): void
    {
        $this->configureProvider('google');
        config([
            'services.facebook.client_id' => '',
            'services.facebook.client_secret' => '',
            'services.facebook.redirect' => 'http://localhost/api/auth/oauth/facebook/callback',
        ]);

        $response = $this->getJson('/api/auth/oauth/providers');

        $response->assertOk()
            ->assertJsonPath('data.providers.0.provider', 'google')
            ->assertJsonPath('data.providers.0.configured', true)
            ->assertJsonPath('data.providers.1.provider', 'facebook')
            ->assertJsonPath('data.providers.1.configured', false)
            ->assertJsonCount(2, 'data.providers');
    }

    public function test_unconfigured_provider_redirect_returns_422_without_external_redirect(): void
    {
        config([
            'services.facebook.client_id' => '',
            'services.facebook.client_secret' => '',
            'services.facebook.redirect' => 'http://localhost/api/auth/oauth/facebook/callback',
        ]);

        $this->getJson('/api/auth/oauth/facebook/redirect')
            ->assertStatus(422)
            ->assertJsonPath('code', 'auth.oauth_not_configured');
    }

    public static function providerDataProvider(): array
    {
        return [
            'google' => ['google'],
            'facebook' => ['facebook'],
        ];
    }

    private function configureProvider(string $provider): void
    {
        config([
            "services.{$provider}.client_id" => 'test-client-id',
            "services.{$provider}.client_secret" => 'test-secret',
            "services.{$provider}.redirect" => 'http://localhost/api/auth/oauth/'.$provider.'/callback',
        ]);
    }
}
