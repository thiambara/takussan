<?php

namespace Tests\Feature\Api\Admin;

use App\Models\AiModel;
use App\Models\AiRoleAssignment;
use App\Services\Ai\AiGateway;
use App\Services\Ai\AiRequest;
use App\Services\Ai\AiUsageRegistry;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\Ai\AgentDEssai;
use Tests\Support\Ai\SocleIaDEssai;
use Tests\Support\Ai\UsageDEssai;
use Tests\TestCase;

/** TCK-2385 (AC1) — la chaîne d'un rôle se règle depuis la console et change le prochain appel. */
class AdminAiRolesTest extends TestCase
{
    use RefreshDatabase;
    use SocleIaDEssai;

    protected function setUp(): void
    {
        parent::setUp();
        $this->installerSocleDEssai();
    }

    public function test_the_roles_show_their_chain_and_its_source(): void
    {
        $this->actingAsRole('super_admin');

        $roles = collect($this->getJson('/api/admin/ai/roles')->assertOk()->json('data.roles'))->keyBy('role');

        $this->assertSame('config', $roles['extraction']['source']);
        $this->assertSame('modele-a', $roles['extraction']['chain'][0]['model']);
        $this->assertSame(['modele-a', 'modele-b'], $this->getJson('/api/admin/ai/roles')->json('data.providers.0.models'));
    }

    /** P274.06 — un modèle réglé dans la console, dont la configuration a perdu le tarif : signalé, jamais coupé. */
    public function test_a_model_without_a_price_is_flagged_on_its_role(): void
    {
        $this->actingAsRole('super_admin');
        AiRoleAssignment::query()->create(['role' => 'extraction', 'chain' => [['provider' => 'anthropic', 'model' => 'modele-a'], ['provider' => 'anthropic', 'model' => 'modele-perdu']]]);
        AiModel::factory()->create(['model' => 'modele-retire', 'active' => false]);
        AiRoleAssignment::query()->create(['role' => 'redaction', 'chain' => [['provider' => 'anthropic', 'model' => 'modele-retire']]]);

        $roles = collect($this->getJson('/api/admin/ai/roles')->assertOk()->json('data.roles'))->pluck('unpriced', 'role');

        $this->assertSame([['provider' => 'anthropic', 'model' => 'modele-perdu']], $roles['extraction']);
        // Retiré n'est pas sans tarif : ses appels se comptent encore.
        $this->assertSame([], $roles['redaction']);
    }

    /** P274.03 — le délai d'un maillon, de un à cinq : celui des vraies classes, au plus court des usages du rôle. */
    public function test_each_role_gives_the_time_left_to_each_link(): void
    {
        $this->actingAsRole('super_admin');
        $this->app->instance(AiUsageRegistry::class, new AiUsageRegistry);

        $delais = collect($this->getJson('/api/admin/ai/roles')->assertOk()->json('data.roles'))->pluck('link_timeouts_seconds', 'role');

        $this->assertSame([60, 25, 13, 7, 5], $delais['extraction']);
        $this->assertSame([65, 27, 15, 8, 5], $delais['vision']);
        $this->assertSame([30, 10, 5, 5, 5], $delais['redaction']);
        $this->assertSame([30, 30, 30, 30, 30], $delais['embedding']);
        $this->assertCount(5, $delais['transcription']);
        $this->assertLessThan($delais['transcription'][0], $delais['transcription'][4]);
    }

    public function test_reordering_a_chain_changes_the_model_called_next_and_is_journaled(): void
    {
        $operateur = $this->actingAsRole('super_admin');
        $modeles = [];
        AgentDEssai::fake(function (string $p, $a, $provider, string $model) use (&$modeles) {
            $modeles[] = $model;

            return ['titre' => 'Villa', 'prix' => 100];
        });

        $this->putJson('/api/admin/ai/roles/extraction', ['chain' => [
            ['provider' => 'anthropic', 'model' => 'modele-b', 'max_tokens' => 800],
            ['provider' => 'anthropic', 'model' => 'modele-a'],
        ]])->assertOk()->assertJsonPath('data.roles.0.source', 'database');
        app(AiGateway::class)->run(new AiRequest(UsageDEssai::KEY, 'x', actor: $operateur));

        $this->assertSame(['modele-b'], $modeles);
        $journal = Activity::query()->where('event', 'super_admin_ai_role_updated')->sole();
        $this->assertSame('modele-a', $journal->properties['before'][0]['model']);
        $this->assertSame('modele-b', $journal->properties['after'][0]['model']);
    }

    /** TCK-2448 — l'affectation suit le catalogue : un modèle ajouté en base s'affecte, un modèle retiré non. */
    public function test_a_chain_follows_the_catalogue(): void
    {
        $this->actingAsRole('super_admin');
        AiModel::factory()->create(['model' => 'modele-neuf']);
        AiModel::factory()->create(['model' => 'modele-retire', 'active' => false]);

        $this->putJson('/api/admin/ai/roles/extraction', ['chain' => [['provider' => 'anthropic', 'model' => 'modele-neuf']]])->assertOk();
        $this->putJson('/api/admin/ai/roles/extraction', ['chain' => [['provider' => 'anthropic', 'model' => 'modele-retire']]])->assertStatus(422)->assertJsonPath('code', 'ai.model_unpriced');
    }

    public function test_an_unknown_provider_an_unpriced_model_and_an_empty_chain_are_refused(): void
    {
        $this->actingAsRole('super_admin');

        $this->putJson('/api/admin/ai/roles/extraction', ['chain' => [['provider' => 'openai', 'model' => 'modele-a']]])
            ->assertStatus(422)->assertJsonValidationErrors('chain.0.provider');
        $this->putJson('/api/admin/ai/roles/extraction', ['chain' => [['provider' => 'anthropic', 'model' => 'inconnu']]])->assertStatus(422)->assertJsonPath('code', 'ai.model_unpriced');
        $this->putJson('/api/admin/ai/roles/extraction', ['chain' => []])->assertStatus(422)->assertJsonValidationErrors('chain');
        $this->putJson('/api/admin/ai/roles/inconnu', ['chain' => [['provider' => 'anthropic', 'model' => 'modele-a']]])->assertStatus(404)->assertJsonPath('code', 'ai.role_unknown');
    }

    public function test_deleting_the_assignment_returns_to_the_configuration(): void
    {
        $this->actingAsRole('super_admin');
        AiRoleAssignment::query()->create(['role' => 'extraction', 'chain' => [['provider' => 'anthropic', 'model' => 'modele-b']]]);

        $this->deleteJson('/api/admin/ai/roles/extraction')->assertOk()->assertJsonPath('data.roles.0.source', 'config');
        $this->assertSame(0, AiRoleAssignment::query()->count());
    }

    /** TCK-2423 + TCK-2450 — une clé sans la déclaration du refus de l'entraînement ne s'affecte pas : à ce fournisseur, rien ne part. */
    public function test_voyage_sans_la_declaration_ne_s_affecte_pas(): void
    {
        $this->actingAsRole('super_admin');
        config(['ai.providers.voyageai.key' => 'k', 'ai.providers.voyageai.training_opt_out' => false, 'ai.pricing.voyageai' => ['modele-v' => ['input' => '1', 'output' => '0', 'cache_read' => '0', 'cache_write' => '0']]]);

        $this->putJson('/api/admin/ai/roles/embedding', ['chain' => [['provider' => 'voyageai', 'model' => 'modele-v']]])
            ->assertStatus(422)->assertJsonValidationErrors(['chain.0.provider' => __('errors.ai.provider_unreachable')]);
        $this->assertDatabaseMissing('ai_role_assignments', ['role' => 'embedding']);

        config(['ai.providers.voyageai.training_opt_out' => true]);
        $this->putJson('/api/admin/ai/roles/embedding', ['chain' => [['provider' => 'voyageai', 'model' => 'modele-v']]])->assertOk();
    }

    public function test_un_role_de_texte_refuse_un_fournisseur_dembeddings_et_linverse(): void
    {
        $this->actingAsRole('super_admin');
        config(['ai.providers.voyageai.key' => 'k', 'ai.providers.voyageai.training_opt_out' => true, 'ai.pricing.voyageai' => ['modele-v' => ['input' => '1', 'output' => '0', 'cache_read' => '0', 'cache_write' => '0']]]);

        $this->putJson('/api/admin/ai/roles/extraction', ['chain' => [['provider' => 'voyageai', 'model' => 'modele-v']]])
            ->assertStatus(422)->assertJsonPath('code', 'ai.provider_role_mismatch');
        $this->putJson('/api/admin/ai/roles/embedding', ['chain' => [['provider' => 'anthropic', 'model' => 'modele-a']]])
            ->assertStatus(422)->assertJsonPath('code', 'ai.provider_role_mismatch');
        $this->putJson('/api/admin/ai/roles/embedding', ['chain' => [['provider' => 'voyageai', 'model' => 'modele-v']]])->assertOk();
    }
}
