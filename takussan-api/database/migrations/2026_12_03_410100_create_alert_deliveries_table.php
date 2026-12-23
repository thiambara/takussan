<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3034 (ADR-0142 § 7) — un ENVOI d'un déclenchement : (déclenchement, règle, canal, destinataire). Jamais l'URL
 * d'un webhook (elle porte le secret du canal) : `recipient_label` en garde l'hôte seul, `recipient_hash` l'empreinte
 * HMAC, qui sert l'idempotence et retrouve le destinataire dans la règle. `error_code` est un code court et sûr
 * (`http_404`, `timeout`…), jamais le corps d'une réponse.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('alert_deliveries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('alert_trigger_id')->constrained('alert_triggers')->cascadeOnDelete();
            $table->foreignId('alert_rule_id')->nullable()->constrained('alert_rules')->nullOnDelete();
            $table->string('channel', 20);
            $table->string('recipient_label');
            $table->string('recipient_hash', 64);
            $table->string('status', 20)->default('pending');
            $table->unsignedSmallInteger('attempts')->default(0);
            $table->string('error_code', 40)->nullable();
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();

            $table->unique(['alert_trigger_id', 'alert_rule_id', 'channel', 'recipient_hash'], 'alert_deliveries_unique_target');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('alert_deliveries');
    }
};
