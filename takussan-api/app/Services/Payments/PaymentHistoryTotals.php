<?php

namespace App\Services\Payments;

use App\Models\Enums\BookingPaymentType;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Services\Dashboard\CollectedPayments;
use Illuminate\Support\Collection;

/**
 * Les totaux de l'historique des paiements, sur toute la sélection (avant la page, plafond compris).
 *
 * - `amount`, `paid_amount`, `remaining_amount` : l'argent qui ENTRE. TCK-3190 (P258.02) — la caution
 *   rendue (`deposit_refund`) sort de l'agence : elle n'y entre pas, et se lit dans `deposit_refunds_*`.
 * - `deposits_*` (TCK-2733) : la part des cautions, que la tuile « Encaissé » exclut — celle du bail
 *   ({@see CollectedPayments::DEPOSIT_TYPES}) et celle d'un séjour. Hors cautions, et hors sommes reçues par le
 *   bailleur (`received_by_landlord_amount`, ADR-0159), le registre égale la tuile.
 * - `count` : toutes les lignes, caution rendue comprise.
 */
final class PaymentHistoryTotals
{
    private const AMOUNTS = ['amount', 'paid_amount', 'remaining_amount', 'deposits_amount', 'deposit_refunds_amount', 'received_by_landlord_amount'];

    /**
     * TCK-3192 (P258.03) — un total par devise : `$currency` (celle de l'agence lue) tient les montants,
     * les autres suivent dans `other_currencies`. Sans agence, la devise la plus fréquente de la sélection.
     * Les comptes portent sur toutes les devises.
     *
     * @param  Collection<int, array<string, mixed>>  $rows  les lignes de {@see PaymentHistory::select()}
     * @return array<string, mixed>
     */
    public static function of(Collection $rows, ?string $currency = null): array
    {
        $currency ??= (string) ($rows->countBy('currency')->sortKeys()->sortDesc()->keys()->first() ?? Currency::default()->value);
        $byCurrency = $rows->groupBy('currency')->map(self::amounts(...))->all();
        $of = fn (string $key): float => AmountsByCurrency::of($byCurrency, $currency, $key);

        return [
            'currency' => $currency,
            'count' => $rows->count(),
            'amount' => $of('amount'),
            'paid_amount' => $of('paid_amount'),
            'remaining_amount' => $of('remaining_amount'),
            'deposits_count' => $rows->filter(self::isDeposit(...))->count(),
            'deposits_amount' => $of('deposits_amount'),
            'deposit_refunds_count' => $rows->filter(self::isDepositRefund(...))->count(),
            'deposit_refunds_amount' => $of('deposit_refunds_amount'),
            'received_by_landlord_amount' => $of('received_by_landlord_amount'),
            ...AmountsByCurrency::others($byCurrency, $currency, self::AMOUNTS),
        ];
    }

    /**
     * Les montants des lignes d'UNE devise.
     *
     * @param  Collection<int, array<string, mixed>>  $rows
     * @return array<string, float>
     */
    private static function amounts(Collection $rows): array
    {
        [$refunds, $incoming] = $rows->partition(self::isDepositRefund(...));

        return [
            'amount' => (float) $incoming->sum('amount'),
            'paid_amount' => (float) $incoming->sum('paid_amount'),
            'remaining_amount' => (float) $incoming->sum('remaining_amount'),
            'deposits_amount' => (float) $incoming->filter(self::isDeposit(...))->sum('paid_amount'),
            'deposit_refunds_amount' => (float) $refunds->sum('paid_amount'),
            'received_by_landlord_amount' => (float) $incoming->where('received_by_landlord', true)->reject(self::isDeposit(...))->sum('paid_amount'),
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
