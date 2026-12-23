<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\AcknowledgeAllAlertTriggerRequest;
use App\Http\Requests\Api\Admin\IndexAlertTriggerRequest;
use App\Http\Resources\Api\Admin\AlertTriggerResource;
use App\Models\AlertTrigger;
use App\Services\Admin\AlertTriggerService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-3034 (ADR-0142 § 7) — le journal des alertes : ce qui a sonné, qui a été prévenu, si l'envoi est parti, et
 * l'acquittement. Lecture à tout niveau, réduite par famille ({@see AlertTriggerService}) ; acquitter, au
 * `super_admin` seul (les deux routes ne déclarent aucun geste).
 */
class AlertTriggerController extends Controller
{
    public function __construct(private readonly AlertTriggerService $triggers) {}

    public function index(IndexAlertTriggerRequest $request): JsonResponse
    {
        $page = $this->triggers->paginate(
            $request->user(),
            $request->filters(),
            $request->includes(),
            $request->ascending(),
            $request->taillePage(),
        );

        return $this->paginated($page, AlertTriggerResource::collection($page->getCollection())->resolve($request));
    }

    public function summary(Request $request): JsonResponse
    {
        return $this->json(['data' => $this->triggers->summary($request->user())]);
    }

    public function acknowledge(Request $request, AlertTrigger $alertTrigger): JsonResponse
    {
        $trigger = $this->triggers->acknowledge($alertTrigger, $request->user());

        return $this->json(['data' => (new AlertTriggerResource($trigger))->resolve($request)]);
    }

    public function acknowledgeAll(AcknowledgeAllAlertTriggerRequest $request): JsonResponse
    {
        return $this->json(['data' => ['acknowledged' => $this->triggers->acknowledgeAll($request->user(), $request->filters())]]);
    }
}
