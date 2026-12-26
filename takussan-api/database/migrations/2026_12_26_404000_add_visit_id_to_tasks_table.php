<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-4040 (P350.03) — la visite dont une tâche est la suite. Écrite par le serveur seul (`TaskController::store()`) ;
 * les tâches déjà posées restent sans lien. Indexée : la fiche d'une visite cherche sa relance par elle.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('tasks', function (Blueprint $table): void {
            $table->foreignId('visit_id')->nullable()->index()->constrained('property_visits')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('tasks', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('visit_id');
        });
    }
};
