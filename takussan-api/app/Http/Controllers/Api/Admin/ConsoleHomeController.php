<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Services\Admin\ConsoleHome\ConsoleHomeService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-3038 (ADR-0142 § 6) — `GET /api/admin/console/home` : l'accueil de la console en un appel, sections omises
 * selon les gestes du niveau ({@see ConsoleHomeService}). Tout opérateur (`platform.console.access`).
 */
class ConsoleHomeController extends Controller
{
    public function __invoke(Request $request, ConsoleHomeService $home): JsonResponse
    {
        return $this->json(['data' => $home->for($request->user(), now())]);
    }
}
