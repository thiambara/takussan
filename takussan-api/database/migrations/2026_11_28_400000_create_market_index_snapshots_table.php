<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3031 (ADR-0141 § 3) — les cases de l'indice Takussan des prix demandés, figées par mois.
 *
 * **Ajout seul**, sur le patron d'ADR-0057 : une ligne écrite ne se réécrit jamais ; l'historique est
 * la suite des instantanés, jamais un recalcul. Une correction de méthode crée un nouveau
 * `method_version`, qui a ses propres lignes.
 *
 * `place_type` porte les alias `geo_city` / `geo_neighborhood` de `PlaceText` (TCK-3026) : lien
 * polymorphe sans clé étrangère, et sans morph map globale (cf. la migration de `place_texts`).
 *
 * L'unicité d'une case compte `bedrooms` NUL comme une valeur (`NULLS NOT DISTINCT`, PostgreSQL 15+) :
 * sans elle, deux lignes « toutes chambres » d'une même case coexisteraient, et la garde
 * d'idempotence ne tiendrait que par l'application. D'où l'index en SQL brut : le constructeur de
 * schéma ne sait pas l'écrire.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('market_index_snapshots', function (Blueprint $table) {
            $table->id();
            $table->date('period');
            $table->smallInteger('method_version')->default(1);
            $table->string('place_type', 40);
            $table->unsignedBigInteger('place_id');
            $table->string('contract', 16);
            $table->string('type_group', 16);
            $table->smallInteger('bedrooms')->nullable();
            $table->string('metric', 20);
            $table->decimal('median', 14, 2);
            $table->decimal('q1', 14, 2);
            $table->decimal('q3', 14, 2);
            $table->integer('sample_size');
            $table->boolean('is_published')->default(false);
            $table->timestamp('computed_at');
            $table->timestamps();

            $table->index(['place_type', 'place_id', 'period'], 'market_index_snapshots_place_idx');
            $table->index(['period', 'method_version', 'is_published'], 'market_index_snapshots_period_idx');
        });

        DB::statement(<<<'SQL'
            CREATE UNIQUE INDEX market_index_snapshots_case_unique
            ON market_index_snapshots (period, method_version, place_type, place_id, contract, type_group, bedrooms, metric)
            NULLS NOT DISTINCT
        SQL);
    }

    public function down(): void
    {
        Schema::dropIfExists('market_index_snapshots');
    }
};
