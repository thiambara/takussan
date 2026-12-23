<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3081 (ADR-0047, amendement du 2026-12-03) — `operator_level_changed` (22 caractères) ne tenait pas
 * dans `end_reason` `string(20)` : un `super_admin` descendu dont la session d'impersonation se ferme aurait
 * fait rejeter l'écriture par PostgreSQL, après que le changement de niveau a été validé.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('impersonation_sessions', function (Blueprint $table): void {
            $table->string('end_reason', 32)->nullable()->change();
        });
    }

    public function down(): void
    {
        // Une cause plus longue que 20 caractères ne tient plus : elle redevient la cause qui l'englobe
        // (l'opérateur a perdu le geste), plutôt que de faire échouer le retour arrière.
        DB::table('impersonation_sessions')
            ->where('end_reason', 'operator_level_changed')
            ->update(['end_reason' => 'operator_revoked']);

        Schema::table('impersonation_sessions', function (Blueprint $table): void {
            $table->string('end_reason', 20)->nullable()->change();
        });
    }
};
