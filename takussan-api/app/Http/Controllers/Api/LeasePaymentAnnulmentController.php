<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\AnnulLeasePaymentRequest;
use App\Http\Resources\LeasePaymentResource;
use App\Models\LeasePayment;
use App\Services\Lease\AnnulationDEncaissement;
use Illuminate\Http\JsonResponse;

/** P349.01 — `POST /api/lease-payments/{payment}/annul` : l'agence annule un encaissement saisi à la main par erreur. */
class LeasePaymentAnnulmentController extends Controller
{
    public function store(AnnulLeasePaymentRequest $request, LeasePayment $payment, AnnulationDEncaissement $annulation): JsonResponse
    {
        $payment = $annulation->annuler($payment, $request->user(), $request->validated('reason'));

        return $this->json([
            'data' => LeasePaymentResource::make($payment)->avecGestes($request->user())->resolve($request),
        ]);
    }
}
