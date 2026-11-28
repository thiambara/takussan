<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3022 (ADR-0141 § 4) — la date à laquelle un bien a QUITTÉ le public (`scopePublic`, ADR-0097).
 *
 * Aucune colonne ne la portait : `archived_at` ne date que l'archivage (et l'archivage efface
 * `published_at`, donc `/status` rend 404 pour un bien archivé par l'application), `updated_at` bouge
 * à chaque écriture. `Property::booted()` la pose quand le bien sort du prédicat et l'efface quand il
 * y revient ; `/status` en déduit `gone` (30 jours), que le proxy du front sert en 410.
 *
 * Reprise des lignes existantes : un bien aujourd'hui loué, vendu ou retiré prend son `updated_at`.
 * C'est une borne HAUTE de la vraie sortie (toute écriture postérieure l'a avancée) : le 410 ne peut
 * qu'arriver plus tard que dû, jamais plus tôt. Les statuts listés sont ceux que `EtatPublicDuBien`
 * rend comme retirés ; un brouillon, une attente de modération ou un refus n'ont pas de date.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('properties', function (Blueprint $table) {
            $table->timestamp('left_public_at')->nullable();
        });

        DB::table('properties')
            ->whereIn('status', ['rented', 'sold', 'archived', 'under_maintenance', 'unavailable'])
            ->whereNull('left_public_at')
            ->update(['left_public_at' => DB::raw('updated_at')]);
    }

    public function down(): void
    {
        Schema::table('properties', function (Blueprint $table) {
            $table->dropColumn('left_public_at');
        });
    }
};
