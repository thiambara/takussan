<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3328 (P278.06) — la marque d'un contact sur place qui porte un numéro que le titulaire du bien a quitté :
 * `suspended` (bien né du radar, plus servi) ou `proposed` (saisi à la main, remplacement proposé).
 *
 * Aucune reprise : l'ancien numéro d'un compte n'est gardé nulle part, un changement déjà fait ne se retrouve pas.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('property_contacts', function (Blueprint $table) {
            $table->string('former_account_phone', 12)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('property_contacts', function (Blueprint $table) {
            $table->dropColumn('former_account_phone');
        });
    }
};
