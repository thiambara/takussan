<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\LeaseTenantOptionsRequest;
use App\Services\Lecture\ClientCite;
use Illuminate\Http\JsonResponse;

/**
 * TCK-3699 (P309.02) — `GET /api/leases/tenant-options?property_id=&search=` : les locataires que le bailleur peut nommer
 * au bail de ce bien ({@see ClientCite::duBailleur()}). Le nom et le compte seulement : la fiche lui reste fermée.
 */
class LeaseTenantOptionsController extends Controller
{
    public const MAX = 50;

    public function __invoke(LeaseTenantOptionsRequest $request): JsonResponse
    {
        return $this->json(['data' => ClientCite::duBailleur($request->user(), $request->property(), $request->validated('search'))
            ->orderBy('last_name')->orderBy('first_name')->orderBy('id')
            ->limit(self::MAX)
            ->get(['id', 'first_name', 'last_name', 'user_id'])
            ->map->only(['id', 'first_name', 'last_name', 'user_id'])]);
    }
}
