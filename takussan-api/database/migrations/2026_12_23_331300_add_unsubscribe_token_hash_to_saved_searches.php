<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3313 (P271.03, ADR-0050 § 4) — l'empreinte du jeton de désinscription que portaient les courriels d'une alerte sans
 * compte, gardée quand la recherche se rattache à un compte : le lien des courriels déjà partis agit encore. Jamais le
 * jeton. Nulle pour une recherche née dans un compte, et pour celles rattachées avant : l'empreinte est partie avec
 * l'abonné.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('saved_searches', function (Blueprint $table) {
            $table->string('unsubscribe_token_hash', 64)->nullable();
            $table->index('unsubscribe_token_hash', 'saved_searches_unsubscribe_token_hash_idx');
        });
    }

    public function down(): void
    {
        Schema::table('saved_searches', function (Blueprint $table) {
            $table->dropIndex('saved_searches_unsubscribe_token_hash_idx');
            $table->dropColumn('unsubscribe_token_hash');
        });
    }
};
