<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Models\Property;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

/**
 * TCK-596 §3B (ADR-0041 §3) — (re)génère le jeton d'export iCal d'un bien. Le jeton est aléatoire
 * (256 bits), stocké HACHÉ, et l'URL n'est rendue qu'ici, une fois : la régénération tue l'ancienne.
 *
 * TCK-3291 (amendement du 2026-12-23) — sous le même droit : dire qu'un lien est actif, par un booléen et rien
 * d'autre, et le couper.
 */
class PropertyIcalTokenController extends Controller
{
    public function show(Property $property): JsonResponse
    {
        $this->authorize('update', $property);

        return $this->json(['data' => ['active' => $property->ical_export_token_hash !== null]]);
    }

    public function store(Request $request, Property $property): JsonResponse
    {
        $this->authorize('update', $property);

        $token = bin2hex(random_bytes(32));
        $property->forceFill(['ical_export_token_hash' => hash('sha256', $token)])->save();

        return $this->json([
            'data' => ['url' => route('ical.export', ['token' => $token])],
        ], 201);
    }

    /** L'empreinte s'efface : l'adresse rend 404, et restaurer un bien supprimé ne la rouvre pas. */
    public function destroy(Property $property): Response
    {
        $this->authorize('update', $property);

        $property->forceFill(['ical_export_token_hash' => null])->save();

        return response()->noContent();
    }
}
