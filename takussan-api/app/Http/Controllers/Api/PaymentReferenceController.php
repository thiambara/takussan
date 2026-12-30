<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\PaymentReferenceRequest;
use App\Models\Booking;
use App\Models\Lease;
use App\Services\Payments\ReferenceDEncaissement;
use Illuminate\Http\JsonResponse;

/** P349.08 — « cette référence a déjà servi » : lu avant d'enregistrer un encaissement, par qui peut l'enregistrer. */
class PaymentReferenceController extends Controller
{
    public function lease(PaymentReferenceRequest $request, Lease $lease): JsonResponse
    {
        return $this->reponse($request, $lease->agency_id);
    }

    public function booking(PaymentReferenceRequest $request, Booking $booking): JsonResponse
    {
        return $this->reponse($request, $booking->agency_id);
    }

    private function reponse(PaymentReferenceRequest $request, ?int $agencyId): JsonResponse
    {
        return $this->json(['data' => [
            'already_used' => ReferenceDEncaissement::dejaUtilisee($request->validated('transaction_id'), $agencyId),
        ]]);
    }
}
