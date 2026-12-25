<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Models\Property;
use App\Services\Property\DemandesOuvertes;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-3542 (P300.08), TCK-3775 (P327.04) — ce qui reste ouvert sur un bien qu'on s'apprête à retirer (loué, vendu, archivé,
 * indisponible, en maintenance) : les candidatures, les offres et les visites que CE lecteur peut clore, et les séjours non
 * terminés. Une lecture ; chaque clôture passe par sa propre route.
 */
class PropertyOpenRequestsController extends Controller
{
    public function __invoke(Request $request, Property $property, DemandesOuvertes $demandes): JsonResponse
    {
        $this->authorize('update', $property);

        return $this->json(['data' => [
            'bookings' => $demandes->reservations($property, $request->user()),
            'visits' => $demandes->visites($property, $request->user()),
        ]]);
    }
}
