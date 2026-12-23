<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3033 (ADR-0141 § 7) — l'adresse du profil Google Business d'une agence.
 *
 * Saisie dans la console par qui configure l'agence (`AgencyUpdateRequest`, hôtes en liste fermée :
 * `App\Rules\ProfilGoogleBusiness`), rendue par `GET /api/public/agencies/{slug}` et émise en `sameAs`
 * du JSON-LD `RealEstateAgent` de la fiche publique. Colonne additive et nullable : aucune ligne
 * existante n'est réécrite.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('agencies', function (Blueprint $table) {
            $table->string('google_business_url', 255)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('agencies', function (Blueprint $table) {
            $table->dropColumn('google_business_url');
        });
    }
};
