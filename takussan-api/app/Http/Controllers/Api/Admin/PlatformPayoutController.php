<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\CancelPlatformPayoutRequest;
use App\Http\Requests\Api\Admin\ClosePlatformPayoutPeriodRequest;
use App\Http\Requests\Api\Admin\MarkPlatformPayoutPaidRequest;
use App\Http\Resources\Api\Admin\PlatformPayoutResource;
use App\Models\Agency;
use App\Models\PlatformPayout;
use App\Services\Billing\PlatformPayoutService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

class PlatformPayoutController extends Controller
{
    /** TCK-3043 — la borne des lignes rendues par `show` ; au-delà, `payments_count` dit combien. */
    private const PAYMENTS_LIMIT = 200;

    public function __construct(private readonly PlatformPayoutService $payouts) {}

    public function index(Request $request): JsonResponse
    {
        // TCK-3043 — l'agence et les trois mains nommées, une requête par relation.
        $payouts = PlatformPayout::buildQuery(request: $request)
            ->with(self::named())
            ->defaultSort('-period_end')
            ->paginate($this->tailleDePage($request, 20));

        return $this->json([
            'data' => PlatformPayoutResource::collection($payouts->items())->resolve($request),
            'meta' => $this->paginationMeta($payouts),
        ]);
    }

    /**
     * TCK-3043 — les comptes par étape, et ce qui attend le geste de l'opérateur (la règle des
     * quatre yeux, celle des gestes : `PlatformPayoutService::mayHold()`).
     */
    public function summary(Request $request): JsonResponse
    {
        return $this->json(['data' => $this->payouts->summary($request->user())]);
    }

    public function show(Request $request, PlatformPayout $payout): JsonResponse
    {
        return $this->json(['data' => $this->presenter($payout, $request)]);
    }

    /**
     * TCK-3043 — ce que la clôture créerait, sans rien écrire. Une lecture : hors `ProtectedActions`,
     * au seul super-admin (aucun geste déclaré).
     */
    public function previewClose(ClosePlatformPayoutPeriodRequest $request): JsonResponse
    {
        $plan = $this->payouts->planClose($this->agencyOf($request), Carbon::parse($request->input('period_end')));
        $names = $this->agencyNames([
            ...array_column($plan['plans'], 'agency_id'),
            ...array_column($plan['excluded'], 'agency_id'),
        ]);

        $totals = [];
        foreach ($plan['plans'] as $p) {
            $t = $totals[$p['currency']] ?? ['currency' => $p['currency'], 'payments_count' => 0, 'gross' => 0.0, 'fee' => 0.0, 'net' => 0.0];
            $t['payments_count'] += $p['payments_count'];
            $t['gross'] += $p['gross'];
            $t['fee'] += $p['fee'];
            $t['net'] += $p['net'];
            $totals[$p['currency']] = $t;
        }
        ksort($totals);

        $periodEnd = Carbon::parse($request->input('period_end'))->toDateString();

        return $this->json([
            'would_create' => array_map(fn (array $p): array => [
                'agency' => $names[$p['agency_id']],
                'period_start' => $p['period_start']->toDateString(),
                'period_end' => $periodEnd,
                'payments_count' => $p['payments_count'],
                'gross' => PlatformPayoutService::decimal($p['gross']),
                'fee' => PlatformPayoutService::decimal($p['fee']),
                'net' => PlatformPayoutService::decimal($p['net']),
                'currency' => $p['currency'],
            ], $plan['plans']),
            'excluded' => $this->namedExcluded($plan['excluded'], $names),
            'totals' => array_values(array_map(fn (array $t): array => [
                'currency' => $t['currency'],
                'payments_count' => $t['payments_count'],
                'gross' => PlatformPayoutService::decimal($t['gross']),
                'fee' => PlatformPayoutService::decimal($t['fee']),
                'net' => PlatformPayoutService::decimal($t['net']),
            ], $totals)),
            'fingerprint' => $plan['fingerprint'],
        ]);
    }

    public function closePeriod(ClosePlatformPayoutPeriodRequest $request): JsonResponse
    {
        $result = $this->payouts->closePeriod(
            $this->agencyOf($request),
            Carbon::parse($request->input('period_end')),
            $request->user(),
            $request->filled('expected_fingerprint') ? $request->string('expected_fingerprint')->toString() : null,
        );

        // TCK-594 — les agences écartées de la clôture globale, avec leur motif
        // (`agency_not_active`, `already_closed`, `mixed_currencies` depuis TCK-733) : un code, le
        // libellé est au front. TCK-3043 : nommées.
        $created = collect($result['created'])->each(fn (PlatformPayout $payout) => $payout->loadMissing(self::named()));

        return $this->json([
            'data' => $created->map(fn (PlatformPayout $payout) => (new PlatformPayoutResource($payout))->resolve($request))->all(),
            'excluded' => $this->namedExcluded($result['excluded'], $this->agencyNames(array_column($result['excluded'], 'agency_id'))),
        ], 201);
    }

    public function approve(Request $request, PlatformPayout $payout): JsonResponse
    {
        $payout = $this->payouts->approve($payout, $request->user());

        return $this->json(['data' => $this->presenter($payout, $request)]);
    }

    public function markPaid(MarkPlatformPayoutPaidRequest $request, PlatformPayout $payout): JsonResponse
    {
        $payout = $this->payouts->markPaid(
            $payout,
            $request->user(),
            $request->processedAt(),
            $request->string('payment_reference')->toString(),
            $request->input('metadata'),
        );

        return $this->json(['data' => $this->presenter($payout, $request)]);
    }

    public function cancel(CancelPlatformPayoutRequest $request, PlatformPayout $payout): JsonResponse
    {
        $payout = $this->payouts->cancel($payout, $request->user(), $request->string('reason')->toString());

        return $this->json(['data' => $this->presenter($payout, $request)]);
    }

    /**
     * TCK-1205 (P95.01) — la projection du `show`, ventilation comprise, rendue aussi par les
     * écritures d'un reversement : elles rendaient `breakdown: null`, comme s'il n'en avait pas.
     * TCK-3043 — plus les noms et les lignes du reversement (bornées).
     *
     * @return array<string, mixed>
     */
    private function presenter(PlatformPayout $payout, Request $request): array
    {
        $payout->load(self::named());
        $payments = $this->payouts->payments($payout, self::PAYMENTS_LIMIT);

        return (new PlatformPayoutResource($payout))
            ->additional([
                'breakdown' => $this->payouts->breakdown($payout),
                'payments' => $payments['items'],
                'payments_count' => $payments['count'],
                'no_approver_left' => $this->payouts->noApproverLeft($payout),
            ])
            ->resolve($request);
    }

    /**
     * TCK-3043 — à qui part l'argent, et qui a clôturé, approuvé, payé. Chargés par cette console
     * seule : `Me\PlatformPayoutController` emploie la même ressource, et l'agence n'y lit pas le
     * nom des opérateurs de la plateforme. Supprimés compris : un reversement garde ses mains.
     *
     * @return array<string, \Closure>
     */
    private static function named(): array
    {
        $person = fn ($q) => $q->withTrashed()->select(['id', 'first_name', 'last_name', 'username']);

        return [
            'agency' => fn ($q) => $q->withTrashed()->select(['id', 'name']),
            'closer' => $person,
            'approver' => $person,
            'payer' => $person,
        ];
    }

    private function agencyOf(ClosePlatformPayoutPeriodRequest $request): ?Agency
    {
        return $request->filled('agency_id')
            ? Agency::query()->findOrFail($request->integer('agency_id'))
            : null;
    }

    /**
     * @param  list<int>  $ids
     * @return array<int, array{id: int, name: string|null}>
     */
    private function agencyNames(array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        $names = Agency::withTrashed()->whereKey(array_unique($ids))->pluck('name', 'id');
        $out = [];
        foreach ($ids as $id) {
            $out[(int) $id] = ['id' => (int) $id, 'name' => $names[$id] ?? null];
        }

        return $out;
    }

    /**
     * `agency_id` et `reason` gardés (contrat de TCK-594), l'agence nommée en plus.
     *
     * @param  list<array{agency_id: int, reason: string}>  $excluded
     * @param  array<int, array{id: int, name: string|null}>  $names
     * @return list<array{agency_id: int, agency: array{id: int, name: string|null}, reason: string}>
     */
    private function namedExcluded(array $excluded, array $names): array
    {
        return array_map(fn (array $e): array => [
            'agency_id' => $e['agency_id'],
            'agency' => $names[$e['agency_id']] ?? ['id' => $e['agency_id'], 'name' => null],
            'reason' => $e['reason'],
        ], $excluded);
    }
}
