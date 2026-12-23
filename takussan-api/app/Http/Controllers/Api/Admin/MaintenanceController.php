<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\StoreMaintenanceRequest;
use App\Services\Admin\MaintenanceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MaintenanceController extends Controller
{
    public function __construct(private readonly MaintenanceService $maintenance) {}

    public function show(): JsonResponse
    {
        // TCK-3074 — la console lit en plus la fenêtre courante avec son auteur, et l'histoire ; le statut public
        // (`MaintenanceStatusController`) reste `status()` seul : il ne nomme personne.
        return $this->json(['data' => $this->maintenance->status() + $this->maintenance->consoleView()]);
    }

    public function store(StoreMaintenanceRequest $request): JsonResponse
    {
        $data = $request->validatedAvecInstants();

        return $this->json(['data' => $this->maintenance->schedule($data, $request->user())], 201);
    }

    public function destroy(Request $request): JsonResponse
    {
        return $this->json(['data' => $this->maintenance->cancel($request->user())]);
    }
}
