<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-4098 (ADR-0039, amendement du 2026-12-27) — la commission de la plateforme se plafonne par paiement, au plan ou par
 * dérogation, et le plafond se fige au paiement comme le taux ; une facture payée en ligne à la plateforme entre dans son
 * reversement à l'agence.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('plans', function (Blueprint $table): void {
            $table->decimal('platform_fee_cap_xof', 15, 2)->nullable();
        });
        Schema::table('agency_subscriptions', function (Blueprint $table): void {
            $table->decimal('platform_fee_cap_xof_override', 15, 2)->nullable();
        });
        foreach (['booking_payments', 'lease_payments'] as $name) {
            Schema::table($name, function (Blueprint $table): void {
                $table->decimal('platform_fee_cap_at_payment', 15, 2)->nullable();
            });
        }
        Schema::table('invoices', function (Blueprint $table): void {
            $table->decimal('platform_fee_pct_at_payment', 5, 2)->nullable();
            $table->decimal('platform_fee_cap_at_payment', 15, 2)->nullable();
            $table->foreignId('platform_payout_id')->nullable()->index()->constrained('platform_payouts')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('invoices', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('platform_payout_id');
            $table->dropColumn(['platform_fee_pct_at_payment', 'platform_fee_cap_at_payment']);
        });
        foreach (['booking_payments', 'lease_payments'] as $name) {
            Schema::table($name, fn (Blueprint $table) => $table->dropColumn('platform_fee_cap_at_payment'));
        }
        Schema::table('agency_subscriptions', fn (Blueprint $table) => $table->dropColumn('platform_fee_cap_xof_override'));
        Schema::table('plans', fn (Blueprint $table) => $table->dropColumn('platform_fee_cap_xof'));
    }
};
