<?php

namespace App\Services\Payments;

/**
 * TCK-3746 (P320.04) — la somme que le fournisseur a rendue du règlement d'une facture, et sa date :
 * `metadata.gateway.refund`, écrite par `PaymentGatewayService::noteInvoiceRefund()`. Un encaissement en
 * double rendu n'y entre pas ({@see DuplicatePayments}).
 */
final class InvoiceRefundNote
{
    public const KEY = 'refund';

    /** @return array{amount: float, at: string}|null */
    public static function of(mixed $metadata): ?array
    {
        $note = is_array($metadata) ? ($metadata['gateway'][self::KEY] ?? null) : null;

        return is_array($note) && is_numeric($note['amount'] ?? null) && is_string($note['at'] ?? null)
            ? ['amount' => (float) $note['amount'], 'at' => $note['at']]
            : null;
    }
}
