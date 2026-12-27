<?php

namespace App\Events\Payments;

use App\Models\BookingPayment;
use App\Models\Invoice;
use App\Models\LeasePayment;
use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * TCK-3742 (P320.02) — un encaissement en ligne n'a rien soldé (réservation close, facture déjà réglée ou
 * annulée, loyer déjà réglé ou annulé) : il est à rembourser. Après la validation de la transaction : la tâche se prend sous le verrou de
 * la réservation, que la fermeture verrouille AVANT ses paiements.
 */
class DuplicatePaymentReceived implements ShouldDispatchAfterCommit
{
    use Dispatchable;

    public function __construct(public readonly BookingPayment|Invoice|LeasePayment $payable) {}
}
