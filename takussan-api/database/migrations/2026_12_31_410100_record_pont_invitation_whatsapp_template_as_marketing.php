<?php

use App\Models\NotificationTemplate;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TCK-4101 (ADR-0132, amendement du 2026-12-31) — Meta a reclassé `pont_invitation` (fr, en) de UTILITY en
 * MARKETING le 2026-11-19, et le porteur a gardé cette catégorie le 2026-12-31 plutôt que de réécrire le corps.
 * Le registre dit la catégorie que Meta applique. L'envoi se fait par nom de gabarit : rien d'autre ne change.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->ecrire(NotificationTemplate::META_CATEGORY_MARKETING);
    }

    public function down(): void
    {
        $this->ecrire(NotificationTemplate::META_CATEGORY_UTILITY);
    }

    private function ecrire(string $categorie): void
    {
        DB::table('notification_templates')
            ->where('channel', 'whatsapp')
            ->where('meta_template_name', 'pont_invitation')
            ->update(['meta_category' => $categorie, 'updated_at' => now()]);
    }
};
