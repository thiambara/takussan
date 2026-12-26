<?php

namespace App\Services\Payments;

use App\Models\BookingPayment;
use App\Models\Enums\PaymentStatus;
use App\Models\LeasePayment;

/**
 * P349.08 (TCK-4019) — une référence de paiement a-t-elle déjà servi dans cette agence ? Un signe à montrer, jamais un refus :
 * un même virement peut couvrir deux loyers. Une ligne annulée ne compte pas. Sans agence, rien ne se compare.
 */
final class ReferenceDEncaissement
{
    public static function dejaUtilisee(string $reference, ?int $agencyId): bool
    {
        if ($agencyId === null) {
            return false;
        }

        return LeasePayment::query()
            ->where('transaction_id', $reference)
            ->where('status', '!=', PaymentStatus::Cancelled->value)
            ->whereHas('lease', fn ($bail) => $bail->where('agency_id', $agencyId))
            ->exists()
            || BookingPayment::query()
                ->where('transaction_id', $reference)
                ->where('status', '!=', PaymentStatus::Cancelled->value)
                ->whereHas('booking', fn ($reservation) => $reservation->where('agency_id', $agencyId))
                ->exists();
    }
}
