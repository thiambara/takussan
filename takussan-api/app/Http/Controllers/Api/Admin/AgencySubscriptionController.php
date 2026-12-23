<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\AssignAgencySubscriptionRequest;
use App\Http\Requests\Api\Admin\CancelAgencySubscriptionRequest;
use App\Http\Requests\Api\Admin\IndexAgencySubscriptionRequest;
use App\Http\Requests\Api\Admin\PreviewAgencySubscriptionRequest;
use App\Http\Requests\Api\Admin\UpdateAgencySubscriptionOverridesRequest;
use App\Http\Resources\Api\Admin\AgencySubscriptionResource;
use App\Http\Resources\Api\Admin\AgencySubscriptionRowResource;
use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\Enums\AgencySubscriptionStatus;
use App\Models\Plan;
use App\Services\Billing\AgencySubscriptionService;
use App\Support\CaseInsensitive;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AgencySubscriptionController extends Controller
{
    public function __construct(private readonly AgencySubscriptionService $subscriptions) {}

    /**
     * TCK-3045 (audit 10, chantier C) — qui paie quoi : les abonnements NON TERMINÉS de toutes les
     * agences, 25 par page. Filtres et tri validés en liste blanche ({@see IndexAgencySubscriptionRequest})
     * puis traduits ICI en colonnes : aucun nom venu de l'URL n'atteint le modèle. `meta.counts` compte
     * par statut sous les mêmes filtres, sauf `filter[status]` (les onglets de la console).
     */
    public function index(IndexAgencySubscriptionRequest $request): JsonResponse
    {
        $filtres = $request->validated('filter') ?? [];

        $base = AgencySubscription::query()
            ->whereNull('agency_subscriptions.ended_at')
            ->whereIn('agency_subscriptions.status', IndexAgencySubscriptionRequest::STATUTS)
            ->when($filtres['plan_id'] ?? null, fn (Builder $q, $planId) => $q->where('agency_subscriptions.plan_id', (int) $planId))
            ->when($filtres['search'] ?? null, function (Builder $q, string $search): void {
                $motif = '%'.addcslashes(CaseInsensitive::fold($search), '\\%_').'%';
                $q->whereHas('agency', fn (Builder $a) => $a->whereRaw(CaseInsensitive::sql('agencies.name').' LIKE ?', [$motif]));
            });

        $compteParStatut = (clone $base)
            ->selectRaw('agency_subscriptions.status, COUNT(*) AS n')
            ->groupBy('agency_subscriptions.status')
            ->toBase()
            ->pluck('n', 'status');
        $counts = [];
        foreach (IndexAgencySubscriptionRequest::STATUTS as $statut) {
            $counts[$statut] = (int) ($compteParStatut[$statut] ?? 0);
        }

        $requete = $base
            ->select('agency_subscriptions.*')
            ->when($filtres['status'] ?? null, fn (Builder $q, string $statut) => $q->where('agency_subscriptions.status', $statut))
            ->with(['agency' => fn ($q) => $q->withTrashed()->select('id', 'name'), 'plan:id,code,label,monthly_price_xof,platform_fee_pct']);

        $tri = (string) ($request->validated('sort') ?? 'agency');
        $sens = str_starts_with($tri, '-') ? 'desc' : 'asc';
        match (ltrim($tri, '-')) {
            'agency' => $requete
                ->leftJoin('agencies', 'agencies.id', '=', 'agency_subscriptions.agency_id')
                ->orderByRaw(CaseInsensitive::sql('agencies.name').' '.$sens),
            'current_period_end' => $requete->orderBy('agency_subscriptions.current_period_end', $sens),
            // Le statut se trie par urgence, pas par ordre alphabétique : l'impayé d'abord.
            'status' => $requete->orderByRaw(
                'CASE agency_subscriptions.status WHEN ? THEN 0 WHEN ? THEN 1 WHEN ? THEN 2 ELSE 3 END '.$sens,
                [AgencySubscriptionStatus::PastDue->value, AgencySubscriptionStatus::Suspended->value, AgencySubscriptionStatus::Trialing->value],
            ),
        };
        $requete->orderBy('agency_subscriptions.id');

        $page = $requete->paginate(25);

        return $this->paginated(
            $page,
            AgencySubscriptionRowResource::collection($page->getCollection())->resolve($request),
            ['counts' => $counts],
        );
    }

    public function show(Request $request, Agency $agency): JsonResponse
    {
        $subscription = $agency->currentSubscription()->with('plan')->first();

        return $this->json([
            'data' => $subscription ? (new AgencySubscriptionResource($subscription))->resolve($request) : null,
        ]);
    }

    /** TCK-3080 — ce que l'attribution du plan ferait (quotas, commission, dépassements), sans rien écrire. */
    public function preview(PreviewAgencySubscriptionRequest $request, Agency $agency): JsonResponse
    {
        $plan = Plan::query()->findOrFail((int) $request->validated('plan_id'));

        return $this->json(['data' => $this->subscriptions->preview($agency, $plan)]);
    }

    public function store(AssignAgencySubscriptionRequest $request, Agency $agency): JsonResponse
    {
        $plan = Plan::query()->findOrFail($request->integer('plan_id'));
        $subscription = $this->subscriptions->assign($agency, $plan, $request->user(), $request->validatedAvecInstants());

        return $this->json([
            'data' => (new AgencySubscriptionResource($subscription))->resolve($request),
        ], 201);
    }

    /** TCK-2222 (P214.01) — les dérogations modifiées sur place, sans clore l'abonnement. */
    public function updateOverrides(UpdateAgencySubscriptionOverridesRequest $request, Agency $agency): JsonResponse
    {
        $subscription = $this->subscriptions->updateOverrides($agency, $request->user(), $request->validated());
        abort_if($subscription === null, 404);

        return $this->json([
            'data' => (new AgencySubscriptionResource($subscription))->resolve($request),
        ]);
    }

    /** TCK-3080 — clôture motivée : `reason` (5 à 500 caractères) exigé, journalisé. */
    public function cancel(CancelAgencySubscriptionRequest $request, Agency $agency): JsonResponse
    {
        $subscription = $this->subscriptions->cancel($agency, $request->user(), (string) $request->validated('reason'));

        return $this->json([
            'data' => $subscription ? (new AgencySubscriptionResource($subscription))->resolve($request) : null,
        ]);
    }
}
