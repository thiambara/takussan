<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3788 (P326.10, ADR-0151 § 8) — `active_leases_count` comptait les ventes signées. Recompté une fois, par la règle de
 * `Lease::scopeLocationsEnCours()` écrite ici en toutes lettres (une migration ne suit pas le code). Seules les agences
 * dont le compte est faux sont écrites. Idempotente.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::update(<<<'SQL'
            UPDATE agencies
            SET active_leases_count = juste.n, updated_at = ?
            FROM (
                SELECT a.id, COUNT(l.id) AS n
                FROM agencies AS a
                LEFT JOIN leases AS l ON l.agency_id = a.id
                    AND l.deleted_at IS NULL
                    AND l.status IN ('active', 'terminating')
                    AND l.type <> 'sale'
                GROUP BY a.id
            ) AS juste
            WHERE juste.id = agencies.id
              AND agencies.active_leases_count IS DISTINCT FROM juste.n
            SQL, [now()]);
    }

    /** Rien à défaire : l'ancien compte était faux, et le prochain changement de statut d'un bail le recalcule. */
    public function down(): void {}
};
