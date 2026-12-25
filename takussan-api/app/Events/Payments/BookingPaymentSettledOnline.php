<?php

namespace App\Events\Payments;

use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * TCK-3740 (P320.01) — l'acompte ou le solde d'une réservation vient de passer à `paid` par la
 * passerelle. Émis à la SEULE transition, comme {@see LeasePaymentSettledOnline}.
 */
class BookingPaymentSettledOnline implements ShouldDispatchAfterCommit
{
    use Dispatchable;

    public function __construct(public readonly int $bookingPaymentId) {}
}
