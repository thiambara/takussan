<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-4096 (P396.04) — ignorer un paiement libère la ligne de banque qui lui était proposée ; l'annuler doit la lui rendre.
 * La ligne ne garde rien de sa proposition, et l'appariement ne se rejoue qu'à l'import : le geste retient donc ce qu'il
 * a libéré (`[{id, confidence}]`).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('reconciliation_ignored_payments', function (Blueprint $table) {
            $table->jsonb('released_lines')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('reconciliation_ignored_payments', function (Blueprint $table) {
            $table->dropColumn('released_lines');
        });
    }
};
