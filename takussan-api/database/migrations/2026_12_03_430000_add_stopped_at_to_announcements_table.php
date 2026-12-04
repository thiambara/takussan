<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3054 — l'annonce ARRÊTÉE se distingue du brouillon : `deactivate` pose `stopped_at` et
 * `stopped_by_id`, `resume` les efface. `is_active` garde son défaut (`true`) : le brouillon par
 * défaut est une règle de la création HTTP (`StoreAnnouncementRequest`), pas de la colonne — les
 * seeders et les tests qui créent une annonce en diffusion n'ont pas à changer.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('announcements', function (Blueprint $table): void {
            $table->timestamp('stopped_at')->nullable()->after('is_active');
            $table->foreignId('stopped_by_id')->nullable()->after('stopped_at')
                ->constrained('users', 'id', 'announcements_stopped_by_id_fk')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('announcements', function (Blueprint $table): void {
            $table->dropForeign('announcements_stopped_by_id_fk');
            $table->dropColumn(['stopped_at', 'stopped_by_id']);
        });
    }
};
