<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Services\Admin\MaintenanceService;
use Illuminate\Http\JsonResponse;

class MaintenanceStatusController extends Controller
{
    public function __construct(private readonly MaintenanceService $maintenance) {}

    public function __invoke(): JsonResponse
    {
        // Un seul instant pour les deux : un changement entre deux lectures donnerait une minute à un statut périmé.
        $now = now();

        return $this->json(
            ['data' => $this->maintenance->status($now)],
            headers: ['Cache-Control' => "max-age={$this->maintenance->statusMaxAge($now)}, public"],
        );
    }
}
