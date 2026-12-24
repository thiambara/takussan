<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3321 (P273.04) — les liens publics vers les pièces d'une demande de passage en agence, créés par qui ne lit
 * pas la demande, sont révoqués : seuls les administrateurs en place de l'agence la lisent. Un créateur dont le
 * compte n'existe plus n'a pas ce droit non plus. Idempotente.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::update(<<<'SQL'
            UPDATE document_share_links AS lien
            SET revoked_at = ?, updated_at = ?
            FROM documents AS piece
            JOIN agency_upgrade_requests AS demande ON demande.id = piece.documentable_id
            WHERE lien.document_id = piece.id
              AND piece.documentable_type = 'App\Models\AgencyUpgradeRequest'
              AND lien.revoked_at IS NULL
              AND NOT EXISTS (
                  SELECT 1 FROM agency_admin_profiles AS admin
                  WHERE admin.user_id = lien.created_by_id
                    AND admin.agency_id = demande.agency_id
                    AND admin.status = 'active'
                    AND admin.deleted_at IS NULL
              )
            SQL, [now(), now()]);
    }

    /** Rien à défaire : rouvrir un lien révoqué republierait une pièce que son auteur ne lit pas. */
    public function down(): void {}
};
