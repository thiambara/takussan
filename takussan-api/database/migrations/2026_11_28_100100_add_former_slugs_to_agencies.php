<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3022 (ADR-0141 § 4) — les anciens slugs d'une agence, sur le patron de
 * `geo_neighborhoods.former_names` (TCK-1080).
 *
 * `Agency::booted()` y ajoute le slug quitté (TCK-1004 permet un changement) ;
 * `GET /api/public/agencies/{slug}` les lit et rend `canonical_slug`, que la fiche du front redirige.
 * `AgencyUpdateRequest` refuse qu'une autre agence reprenne un slug qui redirige encore.
 * Colonne additive et nullable : aucune ligne existante n'est réécrite.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('agencies', function (Blueprint $table) {
            $table->jsonb('former_slugs')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('agencies', function (Blueprint $table) {
            $table->dropColumn('former_slugs');
        });
    }
};
