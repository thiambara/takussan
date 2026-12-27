<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TCK-4070 (P370.01) — une fiche créée par un membre de l'agence naît désormais avec lui pour référent. Les fiches déjà là,
 * sans référent : leur auteur, s'il est encore du personnel actif de l'agence de la fiche et n'est pas le client lui-même.
 *
 * `down()` ne retire que les lignes posées ici et restées telles.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::insert("
            INSERT INTO user_customer_relationships (user_id, customer_id, relationship_type, status, is_primary, started_at, metadata, created_at, updated_at)
            SELECT c.added_by_id, c.id, 'agent_client', 'active', true, c.created_at::date, '{\"reprise\": \"P370.01\"}'::jsonb, now(), now()
            FROM customers c
            JOIN users u ON u.id = c.added_by_id AND u.deleted_at IS NULL AND u.status NOT IN ('blocked', 'deleted')
            WHERE c.deleted_at IS NULL AND c.agency_id IS NOT NULL AND c.added_by_id IS DISTINCT FROM c.user_id
              AND NOT EXISTS (SELECT 1 FROM user_customer_relationships r WHERE r.customer_id = c.id AND r.is_primary)
              AND (
                  EXISTS (SELECT 1 FROM agent_profiles p WHERE p.user_id = c.added_by_id AND p.agency_id = c.agency_id AND p.status = 'active' AND p.deleted_at IS NULL)
                  OR EXISTS (SELECT 1 FROM agency_admin_profiles p WHERE p.user_id = c.added_by_id AND p.agency_id = c.agency_id AND p.status = 'active' AND p.deleted_at IS NULL)
              )
            ON CONFLICT (user_id, customer_id, relationship_type) DO NOTHING");
    }

    public function down(): void
    {
        DB::table('user_customer_relationships')->where('metadata->reprise', 'P370.01')->delete();
    }
};
