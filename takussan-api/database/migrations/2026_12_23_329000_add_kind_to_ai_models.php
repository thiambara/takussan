<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3290 (P274.08, ADR-0085 amendé le 2026-12-23) — le catalogue dit ce que fait un modèle. Une ligne déjà posée prend la
 * nature de son emploi : Voyage AI ne rend que des vecteurs, et ce que joue le rôle ou l'usage de transcription transcrit.
 * Tout le reste est du texte.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ai_models', function (Blueprint $table) {
            $table->string('kind', 20)->default('text');
        });

        DB::table('ai_models')->where('provider', 'voyageai')->update(['kind' => 'embedding']);
        foreach (['embedding', 'transcription'] as $nature) {
            DB::statement(<<<'SQL'
                UPDATE ai_models SET kind = ?
                FROM ai_role_assignments a
                CROSS JOIN LATERAL jsonb_array_elements(a.chain::jsonb) AS maillon
                WHERE a.role = ? AND maillon->>'provider' = ai_models.provider AND maillon->>'model' = ai_models.model
                SQL, [$nature, $nature]);
        }
        DB::statement(<<<'SQL'
            UPDATE ai_models SET kind = 'transcription'
            FROM ai_usage_settings s
            WHERE s.usage_key = 'fil.transcription' AND s.forced_provider = ai_models.provider AND s.forced_model = ai_models.model
            SQL);
    }

    public function down(): void
    {
        Schema::table('ai_models', function (Blueprint $table) {
            $table->dropColumn('kind');
        });
    }
};
