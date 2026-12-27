<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TCK-4063 (P363.01) — « Publier » remettait en ligne un bien archivé en gardant sa date d'archivage :
 * l'annuaire des bailleurs ne le comptait plus. La date des biens déjà rouverts s'efface.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('properties')
            ->whereNotNull('archived_at')
            ->where('status', '<>', 'archived')
            ->update(['archived_at' => null]);
    }

    /** Rien à rendre : la date effacée disait d'un bien ouvert qu'il était archivé. */
    public function down(): void {}
};
