<?php

namespace Tests\Feature\Api\Admin;

use App\Ai\Agents\ConnectionTestAgent;
use App\Ai\Usages\ConnectionTestUsage;
use App\Models\AiCall;
use App\Models\AiModel;
use App\Models\Enums\AiCallOutcome;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Laravel\Ai\Exceptions\RateLimitedException;
use Tests\Support\Ai\SocleIaDEssai;
use Tests\TestCase;

/** TCK-2385 (AC3) — la console voit si une clé est présente, et la teste ; jamais sa valeur. */
class AdminAiProvidersTest extends TestCase
{
    use RefreshDatabase;
    use SocleIaDEssai;

    private const CLE = 'sk-ant-valeur-de-test-a-ne-jamais-rendre';

    protected function setUp(): void
    {
        parent::setUp();
        $this->installerSocleDEssai();
        config(['ai.providers.anthropic.key' => self::CLE]);
    }

    public function test_no_read_route_ever_returns_the_key(): void
    {
        $this->actingAsRole('super_admin');

        foreach (['/api/admin/ai/providers', '/api/admin/ai/roles', '/api/admin/ai/usages'] as $route) {
            $this->assertStringNotContainsString(self::CLE, $this->getJson($route)->assertOk()->getContent(), $route);
        }
        $this->assertTrue($this->getJson('/api/admin/ai/providers')->json('data.0.key_present'));
    }

    public function test_the_connection_test_calls_the_cheapest_priced_model_through_the_gateway(): void
    {
        $this->actingAsRole('super_admin');
        ConnectionTestAgent::fake(['OK']);

        $this->postJson('/api/admin/ai/providers/anthropic/test')->assertOk()
            ->assertJsonPath('data.ok', true)->assertJsonPath('data.model', 'modele-b');

        $call = AiCall::query()->sole();
        $this->assertSame([ConnectionTestUsage::KEY, 'modele-b'], [$call->usage_key, $call->model]);
    }

    /** P274.08 — un modèle de transcription ne reçoit jamais « OK ? » : le test joue un modèle de texte, même plus cher, ou rien. */
    public function test_the_connection_test_only_plays_a_text_model(): void
    {
        $this->actingAsRole('super_admin');
        ConnectionTestAgent::fake(['OK']);
        config(['ai.providers.openai.key' => 'cle-de-test']);
        AiModel::factory()->create(['provider' => 'openai', 'model' => 'modele-t', 'input' => '0.1', 'kind' => 'transcription']);

        $this->postJson('/api/admin/ai/providers/openai/test')->assertStatus(422)->assertJsonPath('code', 'ai.no_text_model');
        $this->assertSame(0, AiCall::query()->count());

        AiModel::factory()->create(['provider' => 'openai', 'model' => 'modele-texte', 'input' => '9', 'kind' => 'text']);
        $this->postJson('/api/admin/ai/providers/openai/test')->assertOk()->assertJsonPath('data.model', 'modele-texte');
    }

    public function test_a_failing_provider_is_reported_without_its_message(): void
    {
        $this->actingAsRole('super_admin');
        ConnectionTestAgent::fake(fn () => throw RateLimitedException::forProvider('anthropic'));

        $this->postJson('/api/admin/ai/providers/anthropic/test')->assertOk()
            ->assertJsonPath('data.ok', false)->assertJsonPath('data.error_code', 'ai.provider_rate_limited');
    }

    public function test_a_missing_key_and_an_unknown_provider_are_refused(): void
    {
        $this->actingAsRole('super_admin');

        $this->postJson('/api/admin/ai/providers/mistral/test')->assertStatus(404)->assertJsonPath('code', 'ai.provider_unknown');
        config(['ai.providers.anthropic.key' => null]);
        $this->postJson('/api/admin/ai/providers/anthropic/test')->assertStatus(422)->assertJsonPath('code', 'ai.provider_key_missing');
    }

    public function test_the_connection_test_is_never_served_from_the_cache(): void
    {
        $this->actingAsRole('super_admin');
        ConnectionTestAgent::fake(['OK', 'OK']);

        $this->postJson('/api/admin/ai/providers/anthropic/test')->assertOk()->assertJsonPath('data.ok', true);
        $this->postJson('/api/admin/ai/providers/anthropic/test')->assertOk()->assertJsonPath('data.ok', true);

        $this->assertSame(0, AiCall::query()->where('outcome', AiCallOutcome::CacheHit)->count());
        $this->assertSame(2, AiCall::query()->where('outcome', AiCallOutcome::Success)->count());
        $this->assertSame(0, (new ConnectionTestUsage)->cacheTtlSeconds());
    }

    public function test_the_connection_test_never_leaks_the_key_or_the_sdk_message(): void
    {
        $this->actingAsRole('super_admin');
        ConnectionTestAgent::fake(fn () => throw new \RuntimeException('boom '.self::CLE));

        $response = $this->postJson('/api/admin/ai/providers/anthropic/test')->assertOk()->assertJsonPath('data.ok', false);

        $this->assertStringNotContainsString(self::CLE, $response->getContent());
        $this->assertStringNotContainsString('boom', $response->getContent());
    }

    public function test_le_test_de_connexion_dun_fournisseur_dembeddings_demande_un_vecteur(): void
    {
        $this->actingAsRole('super_admin');
        config([
            'ai.providers.voyageai.key' => 'cle-de-test',
            'ai.providers.voyageai.training_opt_out' => true,
            'ai.pricing.voyageai' => ['modele-v' => ['input' => '1', 'output' => '0', 'cache_read' => '0', 'cache_write' => '0']],
        ]);
        Http::fake(['api.voyageai.com/*' => Http::response([
            'data' => [['embedding' => array_fill(0, (int) config('radar.similarity.embeddings.dimension'), 0.5), 'index' => 0]],
            'usage' => ['total_tokens' => 2],
        ])]);

        $this->postJson('/api/admin/ai/providers/voyageai/test')->assertOk()
            ->assertJsonPath('data.ok', true)->assertJsonPath('data.model', 'modele-v');

        Http::assertSent(fn ($requete) => $requete->url() === 'https://api.voyageai.com/v1/embeddings');
        $this->assertSame(['voyageai', 'modele-v'], [AiCall::query()->sole()->provider, AiCall::query()->sole()->model]);
    }

    /** La réponse dit le refus : un fournisseur d'embeddings sans `https` n'est pas « une panne » du test de connexion. */
    public function test_une_adresse_dembeddings_sans_https_refuse_le_test_de_connexion(): void
    {
        $this->actingAsRole('super_admin');
        config([
            'ai.providers.voyageai.key' => 'cle-de-test',
            'ai.providers.voyageai.training_opt_out' => true,
            'ai.providers.voyageai.url' => 'http://api.voyageai.com/v1',
            'ai.pricing.voyageai' => ['modele-v' => ['input' => '1', 'output' => '0', 'cache_read' => '0', 'cache_write' => '0']],
        ]);
        Http::fake();

        $this->postJson('/api/admin/ai/providers/voyageai/test')->assertStatus(422)->assertJsonPath('code', 'ai.provider_unreachable');

        Http::assertNothingSent();
    }

    public function test_sans_la_declaration_le_test_de_connexion_nenvoie_rien(): void
    {
        $this->actingAsRole('super_admin');
        config([
            'ai.providers.voyageai.key' => 'cle-de-test',
            'ai.providers.voyageai.training_opt_out' => false,
            'ai.pricing.voyageai' => ['modele-v' => ['input' => '1', 'output' => '0', 'cache_read' => '0', 'cache_write' => '0']],
        ]);
        Http::fake();

        $this->postJson('/api/admin/ai/providers/voyageai/test')->assertStatus(422)->assertJsonPath('code', 'ai.provider_unreachable');

        Http::assertNothingSent();
    }
}
