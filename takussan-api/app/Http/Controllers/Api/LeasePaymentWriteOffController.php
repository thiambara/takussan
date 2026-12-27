<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\WriteOffLeasePaymentRequest;
use App\Http\Resources\LeasePaymentResource;
use App\Models\LeasePayment;
use App\Services\Lease\AbandonDEcheance;
use Illuminate\Http\JsonResponse;

/**
 * P345.04 — `POST /api/lease-payments/{payment}/write-off` : l'agence renonce à une échéance de loyer. Une créance qui
 * s'efface : contrôleur de la famille protégée, second facteur exigé (`ProtectedActions::AGENCY_TWO_FACTOR`).
 */
class LeasePaymentWriteOffController extends Controller
{
    public function store(WriteOffLeasePaymentRequest $request, LeasePayment $payment, AbandonDEcheance $abandon): JsonResponse
    {
        $payment = $abandon->abandonner($payment, $request->user(), $request->validated('reason'));

        return $this->json([
            'data' => LeasePaymentResource::make($payment)->avecGestes($request->user())->resolve($request),
        ]);
    }
}
