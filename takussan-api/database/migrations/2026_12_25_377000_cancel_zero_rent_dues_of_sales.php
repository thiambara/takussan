<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3770 (P326.01, ADR-0151 § 1) — une vente signée recevait douze loyers à 0 F. Ceux qui sont encore ouverts sont
 * annulés, jamais supprimés ; un loyer à 0 F déjà « payé » et toute ligne qui porte un montant restent. Idempotente.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::update(<<<'SQL'
            UPDATE lease_payments AS due
            SET status = 'cancelled', updated_at = ?
            FROM leases AS vente
            WHERE vente.id = due.lease_id
              AND vente.type = 'sale'
              AND due.payment_type = 'rent'
              AND due.amount = 0
              AND due.status IN ('pending', 'late', 'partially_paid', 'failed')
            SQL, [now()]);
    }

    /** Rien à défaire : rouvrir ces lignes redirait un loyer à 0 F en retard. */
    public function down(): void {}
};
