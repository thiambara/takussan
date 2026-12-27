<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3109 (P253.09, ADR-0132 § 4) — le fournisseur qui a pris un relais SMS (`orange`, `mtarget`…) : un accusé se
 * retrouve par (fournisseur, identifiant). Nul pour WhatsApp, dont le canal est le fournisseur, et pour les relais
 * d'avant. Aucun index : la recherche passe par `message_relays_provider_message_unique (channel, provider_message_id)`.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('message_relays', function (Blueprint $table) {
            $table->string('provider', 40)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('message_relays', function (Blueprint $table) {
            $table->dropColumn('provider');
        });
    }
};
