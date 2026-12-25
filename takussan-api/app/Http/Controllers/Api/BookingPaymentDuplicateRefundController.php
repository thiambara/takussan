<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\MarkBookingDuplicateRefundedRequest;
use App\Http\Resources\BookingPaymentResource;
use App\Models\BookingPayment;
use App\Services\Booking\BookingRefundTaskService;
use App\Services\Payments\ConstatDuDoublonRembourse;
use Illuminate\Http\JsonResponse;

/**
 * TCK-3742 (P320.02) — `POST /api/booking-payments/{payment}/duplicate-refunded` : « Doublon remboursé », comme
 * {@see LeasePaymentDuplicateRefundController} pour un loyer. Second facteur exigé (`ProtectedActions`) ;
 * 409 `booking_payment.no_duplicate_to_refund` s'il n'y a rien à constater.
 */
class BookingPaymentDuplicateRefundController extends Controller
{
    public function store(MarkBookingDuplicateRefundedRequest $request, BookingPayment $payment, BookingRefundTaskService $tasks): JsonResponse
    {
        $payment = ConstatDuDoublonRembourse::inscrire($payment, $request->user(), $request->validated()['note'] ?? null, 'booking_payment.no_duplicate_to_refund');
        if ($payment->booking !== null) {
            $tasks->closeIfSettled($payment->booking);
        }

        return $this->json([
            'data' => BookingPaymentResource::make($payment)->resolve($request),
        ]);
    }
}
