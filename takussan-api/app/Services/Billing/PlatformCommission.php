<?php

namespace App\Services\Billing;

use App\Models\BookingPayment;
use App\Models\Enums\Currency;
use App\Models\Invoice;
use App\Models\LeasePayment;

/**
 * TCK-4098 (ADR-0039, amendement du 2026-12-27) — LA commission de la plateforme sur un paiement : le taux figé au
 * paiement, arrondi à l'unité de la devise, puis borné par le plafond figé avec lui. Le plafond vaut pour UN paiement : la
 * pénalité réglée dans le même paiement que le loyer n'a que ce que le loyer en a laissé.
 */
final class PlatformCommission
{
    /** `LEAST` ignore un plafond nul (PostgreSQL) : sans plafond, le montant passe tel quel. */
    public static function capSql(string $fee, string $table): string
    {
        return "LEAST({$fee}, {$table}.platform_fee_cap_at_payment)";
    }

    /** @return array{base: float, late_fee: float} */
    public static function of(BookingPayment|LeasePayment|Invoice $row, float $base, float $lateFee, Currency|string|null $currency): array
    {
        $pct = (float) ($row->platform_fee_pct_at_payment ?? 0);
        $cap = $row->platform_fee_cap_at_payment === null ? INF : (float) $row->platform_fee_cap_at_payment;
        $onBase = min($cap, Currency::roundAmount($base * $pct / 100, $currency));

        return ['base' => $onBase, 'late_fee' => min($cap - $onBase, Currency::roundAmount($lateFee * $pct / 100, $currency))];
    }
}
