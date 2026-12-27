<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Admin\ListReferentialProposalsRequest;
use App\Services\Referentials\ReferentialProposals;
use Illuminate\Http\JsonResponse;

/**
 * TCK-3056 (ADR-0142) — la file unique des propositions des Référentiels (équipements et quartiers), sous
 * `super-admin`. `meta.counts` ne suit ni `filter[kind]` ni `filter[status]` : c'est le compte de la file entière, celui de
 * la pastille.
 */
class ReferentialProposalController extends Controller
{
    public function __construct(private readonly ReferentialProposals $propositions) {}

    public function index(ListReferentialProposalsRequest $request): JsonResponse
    {
        $paginator = $this->propositions->page($request->genres(), $request->taillePage(), $request->numeroPage(), $request->statut());

        return $this->paginated(
            $paginator,
            $paginator->getCollection()->map(fn (array $l) => ['proposed_at' => $this->instant($l['proposed_at'])] + $l)->values(),
            ['counts' => $this->propositions->compter()],
        );
    }
}
