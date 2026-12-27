<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * P351.07 (TCK-4051 ; ADR-0049, amendement du 2026-12-26) — le bailleur a sorti lui-même le bail du brouillon (envoi en
 * signature ou contrat papier) : l'administrateur peut alors compléter la commission une fois après l'activation. Les baux
 * d'avant gardent la règle d'avant.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('leases', function (Blueprint $table) {
            $table->boolean('activated_by_landlord')->default(false);
        });
    }

    public function down(): void
    {
        Schema::table('leases', function (Blueprint $table) {
            $table->dropColumn('activated_by_landlord');
        });
    }
};
