<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\MarkPlatformDuplicateRefundedRequest;
use App\Services\Payments\ConstatDuDoublonRembourse;
use App\Services\Payments\DuplicatePayments;
use Illuminate\Http\JsonResponse;

/**
 * ADR-0159, point 7 — `POST /api/admin/payments/duplicate-refunded` : « Doublon remboursé » de la console, pour les seuls doublons
 * que la plateforme a encaissés. De l'argent qui sort : second facteur récent (`ProtectedActions::STEP_UP`). 409 s'il n'y a rien à
 * constater.
 */
class PlatformDuplicateRefundController extends Controller
{
    public function store(MarkPlatformDuplicateRefundedRequest $request): JsonResponse
    {
        $data = $request->validated();
        $payable = MarkPlatformDuplicateRefundedRequest::TYPES[$data['payable_type']]::query()->findOrFail((int) $data['payable_id']);
        $payable = ConstatDuDoublonRembourse::inscrire($payable, $request->user(), $data['note'] ?? null, parLaPlateforme: true);

        return $this->json(['data' => [
            'payable_type' => $data['payable_type'],
            'payable_id' => (int) $payable->getKey(),
            'duplicate_refund_pending' => DuplicatePayments::anyRefundPending($payable->metadata),
        ]]);
    }
}
