<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3025 (ADR-0141 § 6) — une mesure de Core Web Vitals d'un vrai visiteur du site public.
 *
 * AUCUN identifiant de visiteur : ni compte, ni adresse IP, ni agent utilisateur, ni URL — le gabarit de page
 * seulement, pris dans une liste fermée (`StoreWebVitalRequest`). La liste exacte des colonnes est épinglée par
 * `PublicWebVitalTest` : une colonne de plus rougit. Pas d'`updated_at` : une mesure ne se modifie pas.
 * Purgée après 90 jours (`web-vitals:prune`).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('web_vital_samples', function (Blueprint $table) {
            $table->id();
            $table->string('template', 40);
            $table->string('metric', 8);
            $table->decimal('value', 12, 4);
            $table->string('rating', 20);
            $table->string('device', 10);
            $table->string('connection', 10)->nullable();
            $table->string('locale', 5);
            $table->timestamp('created_at')->useCurrent();

            $table->index(['template', 'metric', 'created_at'], 'web_vital_samples_template_metric_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('web_vital_samples');
    }
};
