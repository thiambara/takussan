<?php

namespace App\Services\Payments;

use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\LeasePaymentType;
use App\Services\Dashboard\CollectedPayments;
use Illuminate\Support\Collection;

/**
 * Les totaux de l'historique des paiements, sur toute la sélection (avant la page, plafond compris).
 *
 * - `amount`, `paid_amount`, `remaining_amount` : l'argent qui ENTRE. TCK-3190 (P258.02) — la caution
 *   rendue (`deposit_refund`) sort de l'agence : elle n'y entre pas, et se lit dans `deposit_refunds_*`.
 * - `deposits_*` (TCK-2733) : la part des cautions, que la tuile « Encaissé » exclut — celle du bail
 *   ({@see CollectedPayments::DEPOSIT_TYPES}) et celle d'un séjour. Hors cautions, le registre égale la tuile.
 * - `count` : toutes les lignes, caution rendue comprise.
 */
final class PaymentHistoryTotals
{
    /**
     * @param  Collection<int, array<string, mixed>>  $rows  les lignes de {@see PaymentHistory::select()}
     * @return array<string, int|float>
     */
    public static function of(Collection $rows): array
    {
        [$refunds, $incoming] = $rows->partition(self::isDepositRefund(...));
        $deposits = $incoming->filter(self::isDeposit(...));
        $sum = fn (Collection $of, string $key): float => round((float) $of->sum($key), 2);

        return [
            'count' => $rows->count(),
            'amount' => $sum($incoming, 'amount'),
            'paid_amount' => $sum($incoming, 'paid_amount'),
            'remaining_amount' => $sum($incoming, 'remaining_amount'),
            'deposits_count' => $deposits->count(),
            'deposits_amount' => $sum($deposits, 'paid_amount'),
            'deposit_refunds_count' => $refunds->count(),
            'deposit_refunds_amount' => $sum($refunds, 'paid_amount'),
        ];
    }

    /** @param  array<string, mixed>  $row */
    private static function isDepositRefund(array $row): bool
    {
        return $row['source'] === 'lease' && $row['payment_type'] === LeasePaymentType::DepositRefund->value;
    }

    /**
     * Le `deposit` d'une réservation est un ACOMPTE, un revenu : seul `security_deposit` y est une caution.
     *
     * @param  array<string, mixed>  $row
     */
    private static function isDeposit(array $row): bool
    {
        return $row['source'] === 'lease'
            ? in_array($row['payment_type'], CollectedPayments::depositTypeValues(), true)
            : $row['payment_type'] === BookingPaymentType::SecurityDeposit->value;
    }
}
