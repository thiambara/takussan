<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3191 (ADR-0143 amendé le 2026-12-23) — une réponse d'annonceur se juge sur elle-même, plus sur l'issue de son
 * message : tranchée le, par qui. Les réponses que l'issue de leur message avait vues sont tranchées avec elle ; une
 * réponse arrivée après l'issue reste à lire.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('radar_consents', function (Blueprint $table) {
            $table->timestamp('settled_at')->nullable();
            $table->foreignId('settled_by_id')->nullable()->constrained('users', 'id', 'radar_consents_settled_by_fk')->nullOnDelete();

            $table->index('settled_by_id', 'radar_consents_settled_by_idx');
        });

        DB::statement(<<<'SQL'
            UPDATE radar_consents
            SET settled_at = COALESCE(o.outcome_at, o.updated_at), settled_by_id = o.outcome_by_id
            FROM radar_outreaches o
            WHERE o.id = radar_consents.radar_outreach_id
              AND o.outcome IS NOT NULL
              AND (o.outcome_at IS NULL OR radar_consents.created_at <= o.outcome_at)
            SQL);
    }

    public function down(): void
    {
        Schema::table('radar_consents', function (Blueprint $table) {
            $table->dropForeign('radar_consents_settled_by_fk');
            $table->dropIndex('radar_consents_settled_by_idx');
            $table->dropColumn(['settled_at', 'settled_by_id']);
        });
    }
};
