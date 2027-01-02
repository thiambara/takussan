<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use App\Services\Lease\LeaseAttention;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-2642 — `GET /api/leases/summary` : les comptes des onglets et des motifs de la liste des baux
 * en UN appel. Même portée que `GET /api/leases` (`Lease::scopeVisibleTo`), puis les filtres de la
 * requête par `Lease::buildQuery()` (`filter[search]`, …). Chaque compte égale le `meta.total` de la
 * liste sous le filtre correspondant (AC4) :
 *
 * | clé | filtre de la liste |
 * |---|---|
 * | `a_traiter` | `filter[a_traiter]=1` |
 * | `active` | `filter[status]=active,terminating` |
 * | `onboarding_pending` | `filter[onboarding_pending]=1` |
 * | `ended` | `filter[status]=expired,terminated,renewed` |
 * | `draft` | `filter[status]=draft,pending_signature` |
 * | `motifs.<motif>` | `filter[motif]=<motif>` |
 */
class LeaseSummaryController extends Controller
{
    /** @var array<string, list<LeaseStatus>> */
    public const STATUS_TABS = [
        'active' => [LeaseStatus::Active, LeaseStatus::Terminating],
        'ended' => [LeaseStatus::Expired, LeaseStatus::Terminated, LeaseStatus::Renewed],
        'draft' => [LeaseStatus::Draft, LeaseStatus::PendingSignature],
    ];

    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();
        $attention = LeaseAttention::for($user);
        $scope = Lease::buildQuery(Lease::query()->visibleTo($user), $request)->getEloquentBuilder();
        // TCK-4104 — un seul passage sur les baux lisibles : chaque motif calculé une fois par bail, l'onglet « à traiter »
        // est leur union. Un `count(*)` par onglet et par motif les recalculait tous treize fois.
        $counts = $attention->counts((clone $scope)->reorder(), array_map(
            fn (array $statuses): array => array_map(fn (LeaseStatus $s): string => $s->value, $statuses),
            self::STATUS_TABS,
        ));
        // L'ordre des onglets de la page (ticket) : à traiter, en cours, entrées en attente, terminés, brouillons.
        $tabs = [
            'a_traiter' => $counts['any'],
            'active' => $counts['status']['active'],
            'onboarding_pending' => $counts['motifs']['onboarding_incomplete'],
            'ended' => $counts['status']['ended'],
            'draft' => $counts['status']['draft'],
        ];
        $motifs = $counts['motifs'];

        return $this->json(['data' => [...$tabs, 'motifs' => $motifs]]);
    }
}
