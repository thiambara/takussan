<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\AnnulLeasePaymentRequest;
use App\Http\Resources\LeasePaymentResource;
use App\Models\LeasePayment;
use App\Services\Lease\AnnulationDeLaPenalite;
use App\Services\Lease\AnnulationDEncaissement;
use Illuminate\Http\JsonResponse;

/** P349.01, P349.04 — l'agence annule un encaissement, ou le règlement d'une pénalité, saisi à la main par erreur. */
class LeasePaymentAnnulmentController extends Controller
{
    public function store(AnnulLeasePaymentRequest $request, LeasePayment $payment, AnnulationDEncaissement $annulation): JsonResponse
    {
        return $this->rendre($request, $annulation->annuler($payment, $request->user(), $request->validated('reason')));
    }

    public function lateFee(AnnulLeasePaymentRequest $request, LeasePayment $payment, AnnulationDeLaPenalite $annulation): JsonResponse
    {
        return $this->rendre($request, $annulation->annuler($payment, $request->user(), $request->validated('reason')));
    }

    private function rendre(AnnulLeasePaymentRequest $request, LeasePayment $payment): JsonResponse
    {
        return $this->json([
            'data' => LeasePaymentResource::make($payment)->avecGestes($request->user())->resolve($request),
        ]);
    }
}
