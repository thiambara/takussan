<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3861 (P333.01, ADR-0110, amendement du 2026-12-26) — les charges mensuelles du bien, à la création de
 * la candidature : son « À verser à l'entrée » compte les charges, comme l'annonce. Même type que
 * `properties.monthly_charges`.
 *
 * Aucune ligne existante n'est rattrapée : une candidature d'avant garde le total qu'elle a montré.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->decimal('monthly_charges_at_booking', 14, 2)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('bookings', function (Blueprint $table) {
            $table->dropColumn('monthly_charges_at_booking');
        });
    }
};
