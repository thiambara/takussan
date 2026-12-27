<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * P351.01 et P351.02 (TCK-4051 ; ADR-0159, points 1 et 4) — qui a reçu la somme : l'agence, par défaut, ou le bailleur.
 * Aucune reprise de données : une ligne ancienne garde l'agence comme détentrice.
 *
 * - `lease_payments.received_by_landlord` : la pièce (loyer, charges, pénalité, caution, et sa restitution) ;
 * - `lease_payments.late_fee_received_by_landlord` : la pénalité de retard de la ligne, réglée à part ;
 * - `booking_payments.received_by_landlord` : l'acompte ou le solde d'une réservation ;
 * - `leases.deposit_retained_amount` : la part de la caution que garde le bailleur qui la détenait. Celle que retient
 *   l'agence reste une facture.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('lease_payments', function (Blueprint $table): void {
            $table->boolean('received_by_landlord')->default(false);
            $table->boolean('late_fee_received_by_landlord')->default(false);
        });
        Schema::table('booking_payments', function (Blueprint $table): void {
            $table->boolean('received_by_landlord')->default(false);
        });
        Schema::table('leases', function (Blueprint $table): void {
            $table->decimal('deposit_retained_amount', 14, 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('leases', function (Blueprint $table): void {
            $table->dropColumn('deposit_retained_amount');
        });
        Schema::table('booking_payments', function (Blueprint $table): void {
            $table->dropColumn('received_by_landlord');
        });
        Schema::table('lease_payments', function (Blueprint $table): void {
            $table->dropColumn(['received_by_landlord', 'late_fee_received_by_landlord']);
        });
    }
};
