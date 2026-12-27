<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TCK-4072 (P372.02) — un bail sans date de fin, déjà renouvelé, reçoit la fin que `LeaseRenewalService::handOver()` lui pose
 * désormais : la veille du bail qui l'a relevé, jamais avant son propre début. Sans elle, son bien se comptait occupé pour
 * toujours. Une marque dans `metadata` permet à `down()` de ne rouvrir que ces lignes, tant que leur fin est restée celle-ci.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement("
            UPDATE leases parent
            SET end_date = releve.fin, metadata = COALESCE(parent.metadata::jsonb, '{}'::jsonb) || jsonb_build_object('reprise_fin', releve.fin::text)
            FROM (
                SELECT p.id, GREATEST(MIN(enfant.start_date)::date - 1, p.start_date::date) AS fin
                FROM leases p
                JOIN leases enfant ON enfant.renewed_from_lease_id = p.id AND enfant.deleted_at IS NULL
                    AND enfant.status NOT IN ('draft', 'pending_signature')
                WHERE p.status = 'renewed' AND p.end_date IS NULL
                GROUP BY p.id, p.start_date
            ) releve
            WHERE releve.id = parent.id");
    }

    public function down(): void
    {
        DB::statement("
            UPDATE leases
            SET end_date = CASE WHEN end_date::date::text = metadata::jsonb->>'reprise_fin' THEN NULL ELSE end_date END,
                metadata = NULLIF(metadata::jsonb - 'reprise_fin', '{}'::jsonb)
            WHERE jsonb_exists(metadata::jsonb, 'reprise_fin')");
    }
};
