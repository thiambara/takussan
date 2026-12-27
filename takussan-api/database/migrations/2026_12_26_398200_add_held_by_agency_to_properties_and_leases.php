<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3982 (P342.01 ; ADR-0036, amendement du 2026-12-26) — « gardé par l'agence » : le titulaire du bien
 * (`user_id`) est à la fois du personnel et bailleur, et le bien n'est pas à lui. Le bail né du bien porte la
 * même réponse. Aucune reprise : rien ne dit à qui sont les biens déjà saisis.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['properties', 'leases'] as $table) {
            Schema::table($table, function (Blueprint $t): void {
                $t->boolean('held_by_agency')->default(false);
            });
        }
    }

    public function down(): void
    {
        foreach (['properties', 'leases'] as $table) {
            Schema::table($table, function (Blueprint $t): void {
                $t->dropColumn('held_by_agency');
            });
        }
    }
};
