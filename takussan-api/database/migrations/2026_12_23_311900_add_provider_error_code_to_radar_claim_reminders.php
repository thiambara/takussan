<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3119 — le code de Meta d'une relance de réclamation non remise (`provider_status = failed`), écrit par
 * `RadarWhatsappReceipts` comme celui de `radar_outreaches` (TCK-2444) : le code seul, jamais le texte de l'erreur, qui
 * peut citer le numéro.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('radar_claim_reminders', function (Blueprint $table) {
            $table->integer('provider_error_code')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('radar_claim_reminders', function (Blueprint $table) {
            $table->dropColumn('provider_error_code');
        });
    }
};
