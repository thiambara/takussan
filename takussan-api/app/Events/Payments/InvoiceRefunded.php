<?php

namespace App\Events\Payments;

use Illuminate\Contracts\Events\ShouldDispatchAfterCommit;
use Illuminate\Foundation\Events\Dispatchable;

/**
 * TCK-3746 (P320.04) — le fournisseur a remboursé, en tout ou en partie, une facture réglée en ligne.
 * Porte la part NEUVE : un événement rejoué n'en a pas. Distribué après la validation.
 */
class InvoiceRefunded implements ShouldDispatchAfterCommit
{
    use Dispatchable;

    public function __construct(
        public readonly int $invoiceId,
        public readonly float $refundedPart,
    ) {}
}
