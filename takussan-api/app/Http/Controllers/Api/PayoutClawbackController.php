<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\SettlePayoutClawbackRequest;
use App\Http\Resources\Bases\BaseResource;
use App\Http\Resources\PayoutClawbackResource;
use App\Models\Payout;
use App\Services\Payout\ReprisesEnCours;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** P346.04 (TCK-4012 ; ADR-0039, amendement du 2026-10-24, point 2.9) — les reprises en cours de l'agence. */
class PayoutClawbackController extends Controller
{
    public function __construct(private readonly ReprisesEnCours $reprises) {}

    public function index(Request $request): JsonResponse
    {
        $this->authorize('create', Payout::class);
        $page = $this->reprises->liste($request->user(), $this->tailleDePage($request));

        return $this->paginated($page, PayoutClawbackResource::collection($page->items())->resolve($request));
    }

    public function settle(SettlePayoutClawbackRequest $request, int $clawback): JsonResponse
    {
        $settled = $this->reprises->solder($request->user(), $clawback, $request->validated('note'));

        return $this->json(['data' => [
            'id' => $settled->id,
            'settled_amount' => $settled->settled_amount,
            'settled_at' => BaseResource::instantOnWire($settled->settled_at),
            'settlement_note' => $settled->settlement_note,
        ]]);
    }
}
