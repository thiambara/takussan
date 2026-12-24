<?php

namespace App\Services\Ai;

use App\Models\AiModel;
use App\Models\AiRoleAssignment;
use App\Models\AiUsageSetting;
use App\Models\Enums\AiModelKind;
use Illuminate\Support\Carbon;

/**
 * TCK-2448 (ADR-0085 §1) — la seule source de vérité de « tarifé et affectable » : l'union des lignes
 * d'`ai_models` et des couples de `config('ai.pricing')`. Une ligne l'emporte sur la configuration
 * pour le même couple, y compris pour retirer un modèle de la configuration. La comparaison des
 * identifiants est exacte (sensible à la casse).
 */
final class AiModelCatalogue
{
    /**
     * Le tarif d'un couple, retiré ou non : un appel déjà parti se compte encore.
     *
     * @return array{input: string, output: string, cache_read: string, cache_write: string}|null
     */
    public function priceOf(string $provider, string $model): ?array
    {
        return $this->row($provider, $model)?->prices() ?? config('ai.pricing')[$provider][$model] ?? null;
    }

    /**
     * P274.06 (ADR-0085, amendement du 2026-12-23) — de chaque chaîne, les modèles sans tarif : réglés dans la console, puis
     * sortis de la configuration. Ils restent appelés, à un coût nul que le budget ne voit pas. Une requête pour toutes.
     *
     * @template TKey of array-key
     *
     * @param  array<TKey, list<ModelLink>>  $chains
     * @return array<TKey, list<array{provider: string, model: string}>>
     */
    public function unpricedIn(array $chains): array
    {
        $rows = AiModel::query()->get(['provider', 'model'])->mapWithKeys(fn (AiModel $row): array => [$row->provider.'/'.$row->model => true]);
        $unpriced = fn (ModelLink $link): bool => ! isset($rows[$link->provider.'/'.$link->model]) && ! isset(config('ai.pricing')[$link->provider][$link->model]);

        return array_map(fn (array $chain): array => array_values(array_map(
            fn (ModelLink $link): array => ['provider' => $link->provider, 'model' => $link->model],
            array_filter($chain, $unpriced),
        )), $chains);
    }

    /** Le tarif que la configuration déclare, chez un fournisseur déclaré : ce à quoi une ligne peut revenir. */
    public function configuredPriceOf(string $provider, string $model): ?array
    {
        return array_key_exists($provider, AiProviderCatalogue::declared()) ? (config('ai.pricing')[$provider][$model] ?? null) : null;
    }

    /** Actif au catalogue, chez un fournisseur déclaré. */
    public function isAssignable(string $provider, string $model): bool
    {
        if (! array_key_exists($provider, AiProviderCatalogue::declared())) {
            return false;
        }
        $row = $this->row($provider, $model);

        return $row !== null ? $row->active : isset(config('ai.pricing')[$provider][$model]);
    }

    /**
     * Tout le catalogue d'un fournisseur déclaré, les modèles retirés compris. La configuration
     * d'abord, puis les modèles ajoutés dans la console.
     *
     * @return list<array{id: int|null, provider: string, model: string, input: string, output: string, cache_read: string, cache_write: string, active: bool, kind: string, origin: 'console'|'config', in_config: bool, updated_at: Carbon|null}>
     */
    public function entries(): array
    {
        $rows = AiModel::query()->orderBy('model')->get()->groupBy('provider');
        $entries = [];
        foreach (array_keys(AiProviderCatalogue::declared()) as $provider) {
            $configured = config('ai.pricing')[$provider] ?? [];
            $byModel = ($rows[$provider] ?? collect())->keyBy('model');
            foreach ($configured as $model => $price) {
                $row = $byModel[$model] ?? null;
                $entries[] = $this->entry($provider, (string) $model, $price, $row, true);
            }
            foreach ($byModel as $model => $row) {
                if (! array_key_exists($model, $configured)) {
                    $entries[] = $this->entry($provider, (string) $model, $row->prices(), $row, false);
                }
            }
        }

        return $entries;
    }

    /** @return list<string> */
    public function assignableModels(string $provider): array
    {
        return array_map(strval(...), array_keys($this->assignableKinds($provider)));
    }

    /**
     * P274.08 — ce que fait un modèle : sa ligne le dit ; à défaut, ce que sert le fournisseur, puis l'emploi que la
     * configuration en fait. Tout le reste est du texte.
     */
    public function kindOf(string $provider, string $model): AiModelKind
    {
        return $this->row($provider, $model)?->kind ?? $this->configuredKind($provider, $model);
    }

    private function configuredKind(string $provider, string $model): AiModelKind
    {
        $transcribes = collect(config('ai.roles.transcription', []))->contains(fn (array $link): bool => $link['provider'] === $provider && $link['model'] === $model);

        return match (config('ai.providers')[$provider]['serves'] ?? ($transcribes ? 'transcription' : null)) {
            'embeddings' => AiModelKind::Embedding,
            'transcription' => AiModelKind::Transcription,
            default => AiModelKind::Text,
        };
    }

    /** La nature des modèles actifs d'un fournisseur, par identifiant. @return array<string, string> */
    public function assignableKinds(string $provider): array
    {
        return array_column(array_filter($this->entries(), fn (array $entry): bool => $entry['provider'] === $provider && $entry['active']), 'kind', 'model');
    }

    /** Le modèle actif de cette nature à l'entrée la moins chère : celui du test de connexion. */
    public function cheapestModel(string $provider, AiModelKind $kind): ?string
    {
        $cheapest = null;
        foreach ($this->entries() as $entry) {
            if ($entry['provider'] === $provider && $entry['active'] && $entry['kind'] === $kind->value && ($cheapest === null || AiMoney::compare($entry['input'], $cheapest['input']) < 0)) {
                $cheapest = $entry;
            }
        }

        return $cheapest['model'] ?? null;
    }

    /**
     * Ce qui emploie un couple : les chaînes en base, les modèles forcés des usages du registre (absent du registre, un
     * usage n'existe pas, ADR-0076 §4 : sa ligne gardée en base ne retient rien — TCK-3442), et les chaînes de repli de
     * la configuration, comptées même quand le rôle a une chaîne en base : revenir à la configuration
     * (`AiRoleController::destroy`) les rejouerait.
     *
     * @return array{roles: list<string>, usages: list<string>, fallback_roles: list<string>}
     */
    public function usesOf(string $provider, string $model): array
    {
        $employs = fn (array $chain): bool => collect($chain)->contains(fn (array $link): bool => $link['provider'] === $provider && $link['model'] === $model);

        return [
            'roles' => AiRoleAssignment::query()->orderBy('role')->get()
                ->filter(fn (AiRoleAssignment $assignment): bool => $employs($assignment->chain))
                ->map(fn (AiRoleAssignment $assignment): string => $assignment->role->value)->values()->all(),
            'usages' => AiUsageSetting::query()->where('forced_provider', $provider)->where('forced_model', $model)->orderBy('usage_key')->pluck('usage_key')
                ->filter(app(AiUsageRegistry::class)->has(...))->values()->all(),
            'fallback_roles' => array_keys(array_filter(config('ai.roles', []), $employs)),
        ];
    }

    private function row(string $provider, string $model): ?AiModel
    {
        return AiModel::query()->where('provider', $provider)->where('model', $model)->first();
    }

    /**
     * @param  array{input: string, output: string, cache_read: string, cache_write: string}  $configured
     * @return array{id: int|null, provider: string, model: string, input: string, output: string, cache_read: string, cache_write: string, active: bool, kind: string, origin: 'console'|'config', in_config: bool, updated_at: Carbon|null}
     */
    private function entry(string $provider, string $model, array $configured, ?AiModel $row, bool $inConfig): array
    {
        return [
            'id' => $row?->id,
            'provider' => $provider,
            'model' => $model,
            ...array_map(AiMoney::canonical(...), $row?->prices() ?? $configured),
            'active' => $row?->active ?? true,
            'kind' => ($row?->kind ?? $this->configuredKind($provider, $model))->value,
            'origin' => $row !== null ? 'console' : 'config',
            'in_config' => $inConfig,
            'updated_at' => $row?->updated_at,
        ];
    }
}
