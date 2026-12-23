<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3326 (P278.05) — « Afficher sur mes annonces » : vérifier un second numéro ne le publie plus.
 *
 * Éteint par défaut. Allumé ici pour les seconds numéros DÉJÀ vérifiés : ils sont servis aux visiteurs aujourd'hui, et la
 * migration ne change pas ce que montre une annonce en ligne (décision du porteur).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('secondary_phone_on_listings')->default(false);
        });

        DB::table('users')->whereNotNull('secondary_phone_verified_at')->update(['secondary_phone_on_listings' => true]);
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn('secondary_phone_on_listings');
        });
    }
};
