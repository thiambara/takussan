<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TCK-4104 — les index que demandent les cent appels les plus lourds de l'API.
 *
 * Chacun est lu par un appel mesuré sur une base de 45 000 loyers (relevé : `docs/backlog/tickets/done/TCK-4104-*.md`) et
 * sans lui la table entière se parcourt, parfois une fois par ligne rendue. Les index partiels portent des faits rares
 * (échec ou doublon d'une passerelle, pénalité payée) : ils pèsent une page et ne coûtent rien à l'écriture ordinaire.
 */
return new class extends Migration
{
    private const INDEX = [
        'sp_bills_imputed_payout_idx' => 'service_provider_bills (imputed_payout_id)',
        'leases_property_status_idx' => 'leases (property_id, status)',
        'inventories_property_idx' => 'inventories (property_id)',
        'maintenance_requests_lease_idx' => 'maintenance_requests (lease_id)',
        'property_collaborators_user_idx' => 'property_collaborators (user_id)',
        'activity_log_causer_recent_idx' => 'activity_log (causer_type, causer_id, created_at DESC, id DESC)',
        'activity_log_moderation_idx' => "activity_log (id) WHERE event = 'super_admin_moderation_decision'",
        'lease_payments_paid_at_idx' => 'lease_payments (paid_at) WHERE paid_at IS NOT NULL',
        'lease_payments_late_fee_paid_at_idx' => 'lease_payments (late_fee_paid_at) WHERE late_fee_paid_at IS NOT NULL',
        'booking_payments_paid_at_idx' => 'booking_payments (paid_at) WHERE paid_at IS NOT NULL',
        'lease_payments_duplicate_idx' => "lease_payments (id) WHERE metadata->'gateway_duplicate_payment' IS NOT NULL",
        'booking_payments_duplicate_idx' => "booking_payments (id) WHERE metadata->'gateway_duplicate_payment' IS NOT NULL",
        'invoices_duplicate_idx' => "invoices (id) WHERE metadata->'gateway_duplicate_payment' IS NOT NULL",
        'lease_payments_gateway_failed_idx' => "lease_payments (id) WHERE metadata->'gateway'->>'last_failed_at' IS NOT NULL",
        'booking_payments_gateway_failed_idx' => "booking_payments (id) WHERE metadata->'gateway'->>'last_failed_at' IS NOT NULL",
    ];

    public function up(): void
    {
        foreach (self::INDEX as $nom => $cible) {
            DB::statement("CREATE INDEX {$nom} ON {$cible}");
        }

        // `activity_log_causer_recent_idx` commence par les mêmes colonnes : le garder ferait écrire deux fois chaque ligne du journal.
        DB::statement('DROP INDEX IF EXISTS causer');
    }

    public function down(): void
    {
        DB::statement('CREATE INDEX IF NOT EXISTS causer ON activity_log (causer_type, causer_id)');

        foreach (array_keys(self::INDEX) as $nom) {
            DB::statement("DROP INDEX IF EXISTS {$nom}");
        }
    }
};
