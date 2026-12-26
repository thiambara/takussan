<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Admin\EndLeaseRequest;
use App\Models\Lease;
use App\Services\Lease\FinDeBailParLaConsole;
use Illuminate\Http\JsonResponse;

/**
 * P345.02 — `POST /api/admin/leases/{lease}/end` : {@see FinDeBailParLaConsole}. `super_admin` seul, step-up
 * (`ProtectedActions::STEP_UP`). Ne rend que la date : l'opérateur ne lit pas le bail.
 */
class LeaseEndController extends Controller
{
    public function store(EndLeaseRequest $request, Lease $lease, FinDeBailParLaConsole $fin): JsonResponse
    {
        $lease = $fin->finir($lease, $request->user(), $request->validated('reason'));

        return $this->json(['data' => [
            'id' => $lease->id,
            'effective_date' => $lease->early_termination_effective_date->toDateString(),
        ]]);
    }
}
