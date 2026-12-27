<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * P355.01, P355.02 et P355.04 (TCK-4053 ; ADR-0039, dernier amendement du 2026-12-26).
 *
 * - `invoices.landlord_share` : ce que le bailleur reçoit d'une facture (`exit_penalty`, `deposit_retention`), écrit quand
 *   elle est réglée. Aucune reprise de données : une facture déjà réglée garde nul, et ne se reverse pas d'office.
 * - `invoices.landlord_payout_*` : le reversement qui l'a prise et sa copie figée, comme la pénalité d'une échéance.
 * - `leases.early_termination_penalty_waived_at` : l'agence a renoncé à l'indemnité ; l'auteur et le motif sont au journal.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('invoices', function (Blueprint $table): void {
            $table->string('landlord_share', 20)->nullable();
            $table->decimal('agency_commission_rate_at_payment', 5, 2)->nullable();
            $table->foreignId('landlord_payout_id')->nullable()->constrained('payouts')->nullOnDelete();
            $table->decimal('landlord_payout_amount', 14, 2)->nullable();
            $table->decimal('landlord_payout_commission_rate', 5, 2)->nullable();
            $table->decimal('landlord_payout_commission_amount', 14, 2)->nullable();

            $table->index('landlord_payout_id', 'invoices_landlord_payout_idx');
            $table->index(['landlord_share', 'paid_at'], 'invoices_landlord_share_idx');
        });

        Schema::table('leases', function (Blueprint $table): void {
            $table->timestamp('early_termination_penalty_waived_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('leases', function (Blueprint $table): void {
            $table->dropColumn('early_termination_penalty_waived_at');
        });

        Schema::table('invoices', function (Blueprint $table): void {
            $table->dropIndex('invoices_landlord_share_idx');
            $table->dropIndex('invoices_landlord_payout_idx');
            $table->dropConstrainedForeignId('landlord_payout_id');
            $table->dropColumn([
                'landlord_share', 'agency_commission_rate_at_payment', 'landlord_payout_amount',
                'landlord_payout_commission_rate', 'landlord_payout_commission_amount',
            ]);
        });
    }
};
