<?php

namespace App\Http\Controllers\Api\Admin;

use App\Domain\Features\Flag;
use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\OverrideFeatureFlagRequest;
use App\Http\Requests\Api\Admin\UpdateFeatureFlagRequest;
use App\Models\Agency;
use App\Models\FeatureFlag;
use App\Services\Features\FeatureFlagEvaluator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

class FeatureFlagController extends Controller
{
    public function __construct(private readonly FeatureFlagEvaluator $evaluator) {}

    public function index(Request $request): JsonResponse
    {
        $stored = FeatureFlag::query()->get()->keyBy('key');
        $segmentsByKey = $stored->map(fn (FeatureFlag $row) => FeatureFlagEvaluator::normalizeSegments($row->segments_json ?? []));
        // TCK-3075 — les noms des agences ciblées, en UNE lecture pour toutes les fonctions : la console les affiche en
        // jetons nommés. Une agence disparue garde son identifiant dans `agency_ids`, sans nom.
        $agencyIds = $segmentsByKey
            ->flatMap(fn (array $segments) => is_array($segments['agency_ids'] ?? null) ? $segments['agency_ids'] : [])
            ->map(fn ($id) => (int) $id)->unique()->values()->all();
        $agencyNames = $agencyIds === [] ? collect() : Agency::query()->whereIn('id', $agencyIds)->pluck('name', 'id');
        $user = $request->user();

        return $this->json([
            'data' => collect(Flag::catalogue())->map(function (array $flag) use ($stored, $segmentsByKey, $agencyNames, $user) {
                $row = $stored[$flag['key']] ?? null;
                $override = $this->evaluator->override($user, $flag['key']);

                return [
                    ...$flag,
                    'enabled' => (bool) ($row?->enabled ?? false),
                    'segments' => $this->segmentsOnWire($segmentsByKey[$flag['key']] ?? [], $agencyNames),
                    'updated_at' => $this->instant($row?->updated_at),
                    // P98.10 (TCK-1176) — l'état évalué pour l'opérateur, bascule de session comprise.
                    'enabled_for_me' => $this->evaluator->isEnabled($flag['key'], $user),
                    // TCK-3075 — la bascule de session elle-même (`null` sans bascule) : « Pour vous » part d'elle,
                    // jamais d'`enabled_for_me`, vrai dès que la fonction est ouverte à tous.
                    'override' => $override['enabled'],
                    'override_expires_at' => $this->instant($override['expires_at']),
                ];
            })->values()->all(),
            // TCK-3075 — les rôles qu'un segment peut cibler, proposés en cases.
            'meta' => ['profile_types' => FeatureFlagEvaluator::PROFILE_TYPES],
        ]);
    }

    /**
     * TCK-3075 — les segments sous une forme FIXE (un objet, jamais `[]`), et le nom de chaque agence ciblée.
     *
     * @param  array<string, mixed>  $segments
     * @param  Collection<int|string, string>  $agencyNames
     * @return array{roles: list<string>, agency_ids: list<int>, rollout_percentage: int, agencies: list<array{id:int,name:string}>}
     */
    private function segmentsOnWire(array $segments, Collection $agencyNames): array
    {
        $agencyIds = array_values(array_map('intval', is_array($segments['agency_ids'] ?? null) ? $segments['agency_ids'] : []));

        return [
            'roles' => array_values(array_map('strval', is_array($segments['roles'] ?? null) ? $segments['roles'] : [])),
            'agency_ids' => $agencyIds,
            'rollout_percentage' => (int) ($segments['rollout_percentage'] ?? 0),
            'agencies' => collect($agencyIds)
                ->filter(fn (int $id) => $agencyNames->has($id))
                ->map(fn (int $id) => ['id' => $id, 'name' => (string) $agencyNames[$id]])
                ->values()->all(),
        ];
    }

    public function update(UpdateFeatureFlagRequest $request, string $key): JsonResponse
    {
        abort_code_unless(Flag::tryFrom($key), 404, 'feature_flag.unknown');
        $data = $request->validated();
        // TCK-600 — la colonne `label` reste (non nulle) ; le libellé affiché est traduit par le front.
        $flag = FeatureFlag::updateOrCreate(
            ['key' => $key],
            [
                'label' => $key,
                'description' => null,
                'enabled' => $data['enabled'],
                'segments_json' => FeatureFlagEvaluator::normalizeSegments($data['segments'] ?? []),
                'updated_by_id' => $request->user()->id,
            ],
        );

        activity('Admin')
            ->causedBy($request->user())
            ->performedOn($flag)
            ->withProperties(['key' => $key, 'enabled' => $flag->enabled, 'segments' => $flag->segments_json])
            ->event('super_admin_feature_flag_updated')
            ->log('Feature flag modifié');

        return $this->index($request);
    }

    public function override(OverrideFeatureFlagRequest $request, string $key): JsonResponse
    {
        $data = $request->validated();
        $this->evaluator->setOverride($request->user(), $key, $data['enabled']);

        return $this->json(['data' => ['key' => $key, 'enabled' => $data['enabled']]]);
    }
}
