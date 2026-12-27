<?php

namespace App\Events\Payments;

use App\Models\BookingPayment;
use App\Models\Invoice;
use App\Models\LeasePayment;
use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;

/** ADR-0159, point 8 — le fournisseur a rendu `$amount` d'un trop-payé : ni le loyer, ni l'acompte, ni la facture ne sont remboursés. */
class DuplicatePaymentRefunded implements ShouldDispatchAfterCommit
{
    use Dispatchable;

    public function __construct(public readonly BookingPayment|Invoice|LeasePayment $payable, public readonly float $amount) {}
}
