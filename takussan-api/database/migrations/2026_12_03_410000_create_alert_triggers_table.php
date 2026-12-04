<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3034 (ADR-0142 § 7) — le journal des alertes : un DÉCLENCHEMENT est une activité alertable qui a trouvé au
 * moins une règle active. `detail` est une liste blanche par événement (`AlertableEvents::detailKeys()`), jamais
 * `activity_log.properties` en entier. Purgé 180 jours après `triggered_at` (`AlertTrigger`, `model:prune`).
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('alert_triggers', function (Blueprint $table) {
            $table->id();
            $table->string('event', 80);
            $table->foreignId('activity_id')->nullable()->constrained('activity_log')->nullOnDelete();
            $table->string('subject_type')->nullable();
            $table->unsignedBigInteger('subject_id')->nullable();
            $table->jsonb('detail')->nullable();
            $table->timestamp('triggered_at');
            $table->timestamp('acknowledged_at')->nullable();
            $table->foreignId('acknowledged_by_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('resolved_at')->nullable();
            $table->string('resolution', 20)->nullable();
            $table->timestamps();

            $table->index(['resolved_at', 'acknowledged_at', 'triggered_at'], 'alert_triggers_state_idx');
            $table->index(['event', 'resolved_at'], 'alert_triggers_event_resolved_idx');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('alert_triggers');
    }
};
