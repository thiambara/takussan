<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * P283.02 (ADR-0039, amendement du 2026-12-24, point 1) — le taux de commission de l'agence, figé à
 * l'encaissement par `PaymentPlatformFeeObserver`. `null` : encaissé avant la livraison, sans reprise
 * de données ; `PayoutCalculator` lit alors le taux du jour. La pénalité de retard, réglée à sa propre
 * date, porte le sien.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('booking_payments', function (Blueprint $table): void {
            $table->decimal('agency_commission_rate_at_payment', 5, 2)->nullable();
        });

        Schema::table('lease_payments', function (Blueprint $table): void {
            $table->decimal('agency_commission_rate_at_payment', 5, 2)->nullable();
            $table->decimal('late_fee_commission_rate_at_payment', 5, 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('booking_payments', function (Blueprint $table): void {
            $table->dropColumn('agency_commission_rate_at_payment');
        });

        Schema::table('lease_payments', function (Blueprint $table): void {
            $table->dropColumn(['agency_commission_rate_at_payment', 'late_fee_commission_rate_at_payment']);
        });
    }
};
