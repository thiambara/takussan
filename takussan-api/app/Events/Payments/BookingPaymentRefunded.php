<?php

namespace App\Events\Payments;

use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * TCK-3744 (P320.03) — une somme d'un paiement de réservation est rendue, constatée par le fournisseur
 * (`PaymentGatewayService::applyStatusToPayment`) ou déclarée par l'agence (`BookingPaymentService::refund`).
 * Porte la part NEUVE, jamais le cumul : un événement rejoué n'en a pas. Distribué après la validation.
 */
class BookingPaymentRefunded implements ShouldDispatchAfterCommit
{
    use Dispatchable;

    public function __construct(
        public readonly int $bookingPaymentId,
        public readonly float $refundedPart,
    ) {}
}
