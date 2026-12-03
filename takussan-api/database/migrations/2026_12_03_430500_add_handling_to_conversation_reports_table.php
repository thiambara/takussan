<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3051 (ADR-0114 § 2, amendement du 2026-12-03) — un signalement de conversation a un état et
 * une issue déclarée.
 *
 * - `handled_at`, `handled_by_id` : quand et par qui le fil a été traité (nuls : à traiter) ;
 * - `outcome` : l'issue déclarée, un code (`dismissed`, `account_blocked`, `property_withdrawn`,
 *   `agency_notified`) — elle n'exécute rien ;
 * - `outcome_note` : le motif de l'opérateur, requis hors `dismissed`, 1 000 caractères au plus.
 *
 * Index `(handled_at, created_at)` : la file lit les signalements ouverts, du plus ancien au plus récent.
 * Les lignes existantes restent à traiter (colonnes nulles).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('conversation_reports', function (Blueprint $table) {
            $table->timestamp('handled_at')->nullable();
            $table->foreignId('handled_by_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('outcome', 32)->nullable();
            $table->string('outcome_note', 1000)->nullable();

            $table->index(['handled_at', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::table('conversation_reports', function (Blueprint $table) {
            $table->dropIndex(['handled_at', 'created_at']);
            $table->dropForeign(['handled_by_id']);
            $table->dropColumn(['handled_at', 'handled_by_id', 'outcome', 'outcome_note']);
        });
    }
};
