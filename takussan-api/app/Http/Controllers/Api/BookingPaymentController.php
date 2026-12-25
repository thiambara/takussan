<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\RefundBookingPaymentRequest;
use App\Http\Requests\Api\StoreBookingPaymentRequest;
use App\Http\Resources\BookingPaymentResource;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Enums\PaymentStatus;
use App\Services\Booking\GestesDeLaReservation;
use App\Services\Model\BookingPaymentService;
use App\Services\Payments\PaymentReceiptPdf;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class BookingPaymentController extends Controller
{
    public function __construct(protected BookingPaymentService $payments) {}

    public function index(Request $request, Booking $booking): JsonResponse
    {
        // TCK-587 — la règle de `BookingPolicy::view`, à l'identique : l'ancien helper la recopiait.
        $this->authorize('view', $booking);

        $payments = $booking->payments()
            ->latest()
            ->paginate($this->tailleDePage($request, 20));

        return $this->paginated($payments, BookingPaymentResource::collection($payments)->toArray($request));
    }

    public function store(StoreBookingPaymentRequest $request, Booking $booking): JsonResponse
    {

        $data = $request->validatedAvecInstants();

        // TCK-172 — when the customer (not staff) posts the payment, force
        // the status to `pending` so the gateway flow can take it from there;
        // ignore any client-provided shortcut to `paid`.
        // TCK-596 — « bailleur direct du bien », plus `isOwnerAt(agence)` : tout bailleur de
        // l'agence comptait comme encaisseur. Même règle que l'autorisation (`BookingMoneyAccess`),
        // portée par `StoreBookingPaymentRequest::payeurClient()`.
        $user = $request->user();
        if ($request->payeurClient()) {
            // TCK-3468 (P280.04, décision du porteur) — le client ne paie qu'un séjour accepté
            // (`confirmed`) : la règle d'`abilities.pay` (TCK-3007).
            $refus = GestesDeLaReservation::refusDuPaiementDuClient($booking);
            if ($refus !== null) {
                abort_code(422, $refus);
            }
            $data['status'] = PaymentStatus::Pending->value;
            $data['paid_at'] = null;
            unset($data['payment_method'], $data['transaction_id']);
            // TCK-1309 (P133.05) — le montant et sa nature sont dérivés, jamais lus du navigateur.
            [$data['amount'], $data['payment_type']] = $this->payments->dueFromCustomer($booking);
        } else {
            // TCK-1916 (P170.02, décision du porteur) — le personnel enregistre sur une réservation
            // `pending`, `confirmed` ou `completed`, et dans la borne du reste dû (vérifiée par le
            // service, sous verrou).
            abort_code_unless($booking->acceptsStaffPayment(), 422, 'booking_payment.booking_not_payable');
        }

        $payment = $this->payments->create($booking, $user, $data, boundedByRemaining: ! $request->payeurClient());

        return $this->json([
            'data' => BookingPaymentResource::make($payment)->resolve($request),
        ], 201);
    }

    /**
     * TCK-172 — GET /api/booking-payments/{payment}/receipt — PDF download
     * for a paid (acquittée) payment row. Both the customer and the agent
     * can download. TCK-3744 (P320.03) — servi aussi une fois tout remboursé : il le dit.
     */
    public function receipt(Request $request, BookingPayment $payment, PaymentReceiptPdf $pdf): Response
    {
        $payment->loadMissing('booking');
        abort_unless($payment->booking, 404);
        $this->authorize('view', $payment->booking);
        abort_code_unless(
            in_array($payment->status, [PaymentStatus::Paid, PaymentStatus::Refunded], true),
            422,
            'booking_payment.receipt_unpaid'
        );

        $body = $pdf->forBookingPayment($payment);
        $filename = 'quittance-'.($payment->receipt_number ?? $payment->id).'.pdf';

        return new Response($body, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
        ]);
    }

    public function refund(RefundBookingPaymentRequest $request, BookingPayment $payment): JsonResponse
    {
        $payment->loadMissing('booking');
        abort_unless($payment->booking, 404);

        $data = $request->validated();

        $payment = $this->payments->refund($payment, $data);

        return $this->json([
            'data' => BookingPaymentResource::make($payment)->resolve($request),
        ]);
    }
}
