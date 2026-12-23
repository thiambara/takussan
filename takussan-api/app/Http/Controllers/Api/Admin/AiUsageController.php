<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\UpdateAiUsageRequest;
use App\Models\AiEvaluationRun;
use App\Models\AiUsageSetting;
use App\Models\Enums\AiModelRole;
use App\Services\Ai\AiBudget;
use App\Services\Ai\AiModelCatalogue;
use App\Services\Ai\AiMoney;
use App\Services\Ai\AiProviderCatalogue;
use App\Services\Ai\AiUsage;
use App\Services\Ai\AiUsageRegistry;
use App\Services\Ai\EmbeddingUsage;
use App\Services\Ai\ModelLink;
use App\Services\Ai\ModelResolver;
use App\Services\Ai\TranscriptionUsage;
use Illuminate\Http\JsonResponse;

/** TCK-2385 (ADR-0076 §4, §12) — coupe-circuit, modèle forcé et plafond des usages. */
class AiUsageController extends Controller
{
    public function __construct(
        private readonly AiUsageRegistry $registry,
        private readonly ModelResolver $resolver,
        private readonly AiBudget $budget,
        private readonly AiProviderCatalogue $providers,
        private readonly AiModelCatalogue $models,
    ) {}

    public function index(): JsonResponse
    {
        $settings = AiUsageSetting::query()->get()->keyBy('usage_key');
        $chains = array_map(fn (AiUsage $usage): array => $this->resolver->chainFor($usage, $settings[$usage->key()] ?? null), $this->registry->all());
        $unpriced = $this->models->unpricedIn($chains);

        return $this->json(['meta' => ['usd_to_xof' => (string) config('ai.usd_to_xof')], 'data' => array_values(array_map(function (AiUsage $usage) use ($settings, $chains, $unpriced): array {
            $setting = $settings[$usage->key()] ?? null;

            return [
                'key' => $usage->key(),
                'role' => $usage->role()->value,
                'prompt_version' => $usage->promptVersion(),
                'max_data_class' => $usage->maxDataClass()->value,
                'authority' => $usage->authority()->value,
                'enabled' => $setting?->enabled ?? true,
                'forced' => $setting?->forcedLink(null)?->toArray(),
                'daily_budget_usd' => $this->amount($setting?->daily_budget_usd ?? $usage->dailyBudgetUsd()),
                'default_daily_budget_usd' => $this->amount($usage->dailyBudgetUsd()),
                'spent_today_usd' => $this->budget->spentToday($usage->key()),
                'chain' => array_map(fn (ModelLink $link): array => $link->toArray(), $chains[$usage->key()]),
                // P274.07 — tous les rôles que l'usage peut jouer, `vision` compris pour ses captures, et la chaîne de chacun.
                'played_roles' => array_map(fn (AiModelRole $role): array => [
                    'role' => $role->value,
                    'chain' => array_map(fn (ModelLink $link): array => $link->toArray(), $this->resolver->chainFor($usage, $setting, $role)),
                ], $this->registry->rolesOf($usage)),
                // P274.06 — les modèles de cette chaîne qui n'ont pas de tarif : leur coût n'entre pas dans le plafond.
                'unpriced' => $unpriced[$usage->key()],
            ];
        }, $this->registry->all()))]);
    }

    public function update(UpdateAiUsageRequest $request, string $usage): JsonResponse
    {
        abort_code_unless($this->registry->has($usage), 404, 'ai.usage_unknown');
        $data = $request->safe()->except('override_reason');
        $motif = $request->validated('override_reason');
        // Un modèle forcé se pose et se retire d'un bloc : la requête exige les deux ou aucun quand
        // elle les pose, mais `forced_model: null` seul passerait et laisserait un fournisseur
        // orphelin, qu'`AiUsageSetting::forcedLink()` ignore sans le dire.
        if (array_key_exists('forced_provider', $data) || array_key_exists('forced_model', $data)) {
            $setting = AiUsageSetting::query()->where('usage_key', $usage)->first();
            $provider = array_key_exists('forced_provider', $data) ? $data['forced_provider'] : $setting?->forced_provider;
            $model = array_key_exists('forced_model', $data) ? $data['forced_model'] : $setting?->forced_model;
            [$data['forced_provider'], $data['forced_model']] = filled($provider) && filled($model) ? [$provider, $model] : [null, null];
        }
        if (filled($data['forced_model'] ?? null) && ! $request->keepsTheForcing()) {
            abort_code_unless((new ModelLink($data['forced_provider'], $data['forced_model']))->isPriced(), 422, 'ai.model_unpriced');
            // TCK-2979 — le rôle que joue l'usage : embeddings, transcription, ou texte (le juge ne distingue pas les rôles de texte).
            $usageJoue = $this->registry->get($usage);
            $role = match (true) {
                $usageJoue instanceof EmbeddingUsage => AiModelRole::Embedding,
                $usageJoue instanceof TranscriptionUsage => AiModelRole::Transcription,
                default => AiModelRole::Redaction,
            };
            abort_code_unless($this->providers->servesRole($data['forced_provider'], $role), 422, 'ai.provider_role_mismatch');
            $link = new ModelLink($data['forced_provider'], $data['forced_model']);
            abort_code_unless($link->fits($role), 422, 'ai.model_kind_mismatch');
            // P274.04 — le même cliquet qu'à l'affectation d'un rôle, sur chaque rôle que l'usage joue ; jamais évalué, il se force.
            $sousLaReference = collect($this->registry->rolesOf($usageJoue))->contains(fn (AiModelRole $joue): bool => AiEvaluationRun::latestFor($joue, $link)?->below_baseline === true);
            abort_code_if($sousLaReference && blank($motif), 422, 'ai.evaluation_below_baseline');
        }

        $setting = AiUsageSetting::query()->firstOrNew(['usage_key' => $usage]);
        $before = ['enabled' => $setting->enabled ?? true, 'forced_provider' => $setting->forced_provider, 'forced_model' => $setting->forced_model, 'daily_budget_usd' => $setting->daily_budget_usd];
        $setting->fill([...$data, 'enabled' => $data['enabled'] ?? $setting->enabled ?? true, 'updated_by_id' => $request->user()->id])->save();

        activity('Admin')
            ->causedBy($request->user())
            ->performedOn($setting)
            ->withProperties([
                'usage' => $usage,
                'before' => $before,
                'after' => ['enabled' => $setting->enabled, 'forced_provider' => $setting->forced_provider, 'forced_model' => $setting->forced_model, 'daily_budget_usd' => $setting->daily_budget_usd],
                'override_reason' => $motif,
            ])
            ->event('super_admin_ai_usage_updated')
            ->log('Réglages d\'un usage IA modifiés');

        return $this->index();
    }

    private function amount(?string $usd): ?string
    {
        return $usd === null ? null : AiMoney::canonical($usd);
    }
}
