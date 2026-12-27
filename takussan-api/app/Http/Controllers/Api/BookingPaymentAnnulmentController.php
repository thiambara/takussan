<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\AnnulBookingPaymentRequest;
use App\Http\Resources\BookingPaymentResource;
use App\Models\BookingPayment;
use App\Services\Booking\AnnulationDUnAcompte;
use Illuminate\Http\JsonResponse;

/** P349.06 — `POST /api/booking-payments/{payment}/annul` : un acompte saisi à la main par erreur, sans remboursement. */
class BookingPaymentAnnulmentController extends Controller
{
    public function store(AnnulBookingPaymentRequest $request, BookingPayment $payment, AnnulationDUnAcompte $annulation): JsonResponse
    {
        $payment = $annulation->annuler($payment, $request->user(), $request->validated('reason'));

        return $this->json(['data' => BookingPaymentResource::make($payment)->resolve($request)]);
    }
}
