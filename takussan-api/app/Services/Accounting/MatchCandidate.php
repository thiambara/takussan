<?php

namespace App\Services\Accounting;

readonly class MatchCandidate
{
    public function __construct(
        public int $id,
        public string $type, // short key: booking_payment, lease_payment, invoice
        public string $label,
        public string $amount,
        public string $currency,
        public ?string $reference,
        public ?string $paidAt,
        public ?string $payerName,
        // TCK-1526 (P110.04) — le statut du payable (valeur de l'enum de son type) : un acompte
        // remboursé reste candidat, et le dit.
        public ?string $status = null,
        // ADR-0159, point 10 — le doublon désigné (`duplicate:<indice>`), à renvoyer tel quel à la confirmation.
        public ?string $part = null,
    ) {}
}
