<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\StorePlanRequest;
use App\Http\Requests\Api\Admin\UpdatePlanRequest;
use App\Http\Resources\Api\Admin\PlanResource;
use App\Models\Enums\AgencySubscriptionStatus;
use App\Models\Plan;
use App\Services\Reporting\PlatformReportingService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;

class PlanController extends Controller
{
    public function __construct(private readonly PlatformReportingService $reporting) {}

    public function index(Request $request): JsonResponse
    {
        $plans = Plan::buildQuery(request: $request)
            ->defaultSort('sort_order')
            ->withCount(self::agregats())
            ->get();
        $this->avecRevenu($plans);

        return $this->json(['data' => PlanResource::collection($plans)->resolve($request)]);
    }

    public function store(StorePlanRequest $request): JsonResponse
    {
        $plan = Plan::query()->create($request->validated());
        $plan->loadCount(self::agregats());
        $this->avecRevenu(collect([$plan]));

        activity('Billing')
            ->causedBy($request->user())
            ->performedOn($plan)
            ->event('super_admin_plan_created')
            ->log('Plan created');

        return $this->json(['data' => (new PlanResource($plan))->resolve($request)], 201);
    }

    public function update(UpdatePlanRequest $request, Plan $plan): JsonResponse
    {
        $data = $request->validated();

        // TCK-2114 (P214.02) — `limits` se FUSIONNE clé par clé avec les bornes en base, comme
        // `settings` d'une agence (TCK-593) : `limits: {max_agents: 5}` effaçait les deux autres
        // bornes, qu'un plan sans borne lit comme illimitées. Une clé envoyée à `null` est retirée ;
        // `limits: null` en entier garde son sens (le plan n'a plus de bornes).
        if (is_array($data['limits'] ?? null)) {
            $data['limits'] = array_filter(
                array_replace($plan->limits ?? [], $data['limits']),
                fn ($value) => $value !== null,
            );
        }

        $plan->update($data);

        activity('Billing')
            ->causedBy($request->user())
            ->performedOn($plan)
            ->event('super_admin_plan_updated')
            ->log('Plan updated');

        $plan->refresh()->loadCount(self::agregats());
        $this->avecRevenu(collect([$plan]));

        return $this->json(['data' => (new PlanResource($plan))->resolve($request)]);
    }

    public function destroy(Request $request, Plan $plan): JsonResponse
    {
        abort_code_if($plan->subscriptions()->exists(), 409, 'plan.in_use');

        activity('Billing')
            ->causedBy($request->user())
            ->performedOn($plan)
            ->event('super_admin_plan_deleted')
            ->log('Plan deleted');

        $plan->delete();

        return $this->json(['data' => ['deleted' => true]]);
    }

    /**
     * TCK-3045 — l'impact d'une modification, par sous-requêtes agrégées (une requête pour la liste) :
     * abonnements NON TERMINÉS du plan (`ended_at` nul, statut autre qu'`ended`), dont en essai, en
     * impayé, et ceux dont la commission est négociée — une commission changée ne les touche pas.
     *
     * @return array<string, \Closure(Builder): void>
     */
    private static function agregats(): array
    {
        $nonTermine = fn (Builder $q) => $q->whereNull('ended_at')
            ->where('status', '!=', AgencySubscriptionStatus::Ended->value);

        return [
            'subscriptions as agencies_count' => fn (Builder $q) => $nonTermine($q),
            'subscriptions as trialing_count' => fn (Builder $q) => $nonTermine($q)
                ->where('status', AgencySubscriptionStatus::Trialing->value),
            'subscriptions as past_due_count' => fn (Builder $q) => $nonTermine($q)
                ->where('status', AgencySubscriptionStatus::PastDue->value),
            'subscriptions as fee_override_count' => fn (Builder $q) => $nonTermine($q)
                ->whereNotNull('platform_fee_pct_override'),
        ];
    }

    /**
     * Le revenu mensuel de chaque plan : LA règle du MRR du rapport ({@see PlatformReportingService::mrrByPlanAt()}),
     * une requête pour tous les plans.
     *
     * @param  Collection<int, Plan>  $plans
     */
    private function avecRevenu(Collection $plans): void
    {
        $revenus = $this->reporting->mrrByPlanAt(now());

        foreach ($plans as $plan) {
            $plan->setAttribute('monthly_revenue', $revenus[$plan->id] ?? '0.00');
        }
    }
}
