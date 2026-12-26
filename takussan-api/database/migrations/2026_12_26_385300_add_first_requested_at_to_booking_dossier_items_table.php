<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3853 (P325.03, ADR-0110 amendé le 2026-12-25) — la PREMIÈRE demande d'une pièce, d'où partent les trois jours qui
 * tiennent la demande. `requested_at` est réécrit à chaque relance. Sans rattrapage : une pièce déjà demandée reste nulle,
 * et l'échéance de sa demande ne change pas.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('booking_dossier_items', function (Blueprint $table) {
            $table->timestamp('first_requested_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('booking_dossier_items', function (Blueprint $table) {
            $table->dropColumn('first_requested_at');
        });
    }
};
