<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\MarkLeaseDuplicateRefundedRequest;
use App\Http\Resources\LeasePaymentResource;
use App\Models\LeasePayment;
use App\Services\Payments\ConstatDuDoublonRembourse;
use Illuminate\Http\JsonResponse;

/**
 * TCK-608 — `POST /api/lease-payments/{payment}/duplicate-refunded` : « Doublon remboursé ».
 *
 * Pose `refunded_at` sur chaque doublon d'encaissement non remboursé de l'échéance (part pénalité
 * comprise), sous le verrou de la ligne, et journalise le geste (`activity('LeasePayment')`). La page
 * de retour cesse alors d'annoncer « l'agence vous remboursera » ; un doublon inscrit ensuite rallume le
 * drapeau. 409 `lease_payment.no_duplicate_to_refund` s'il n'y a rien à constater, 422
 * `lease_payment.duplicate_refund_by_platform` si la plateforme a encaissé (ADR-0159, point 7).
 *
 * De l'argent qui SORT : contrôleur de la famille protégée (`ProtectedActions::FAMILY_CONTROLLERS`),
 * second facteur exigé (`AGENCY_TWO_FACTOR`), comme le remboursement d'une réservation.
 */
class LeasePaymentDuplicateRefundController extends Controller
{
    public function store(MarkLeaseDuplicateRefundedRequest $request, LeasePayment $payment): JsonResponse
    {
        $payment = ConstatDuDoublonRembourse::inscrire($payment, $request->user(), $request->validated()['note'] ?? null);

        return $this->json([
            'data' => LeasePaymentResource::make($payment)->resolve($request),
        ]);
    }
}
