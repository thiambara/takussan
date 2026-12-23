<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\WithdrawPropertyRequest;
use App\Http\Resources\Api\Admin\PropertySheetResource;
use App\Models\Property;
use App\Services\Property\PropertyModerationService;
use Illuminate\Http\JsonResponse;

/**
 * TCK-3053 (décision 3a) — `POST /api/admin/properties/{property}/withdraw` : « Retirer du site… », le retrait que la
 * modération fait (`hide` / `remove`), depuis le catalogue. Le verrou, la fermeture des sources ouvertes, le journal et
 * la notification de l'agence sont ceux de {@see PropertyModerationService::withdraw()}. Déjà verrouillé : 409.
 */
class PropertyWithdrawController extends Controller
{
    public function __invoke(WithdrawPropertyRequest $request, Property $property, PropertyModerationService $moderation): JsonResponse
    {
        $data = $request->validated();
        $withdrawn = $moderation->withdraw($property, $request->user(), $data['decision'], $data['reason_code'], $data['reason'] ?? null);

        if ($data['decision'] === 'remove') {
            return $this->json(['data' => ['id' => $withdrawn->id, 'decision' => 'remove']]);
        }

        $withdrawn->refresh()->load(['address', 'agency', 'media', 'platformHoldBy']);

        return $this->json(['data' => (new PropertySheetResource($withdrawn))->resolve()]);
    }
}
