<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * P362.02 (TCK-4090 ; ADR-0174, point 6) — la commission d'une vente est un montant (2 000 000 sur 45 000 000) : le taux qui s'en
 * déduit n'a pas deux décimales. Arrondi à la copie d'un reversement, il ne redonnait plus la commission au relevé.
 */
return new class extends Migration
{
    private const TABLES = ['payout_lease_payment', 'payout_clawbacks'];

    public function up(): void
    {
        foreach (self::TABLES as $table) {
            DB::statement("ALTER TABLE {$table} ALTER COLUMN commission_rate TYPE numeric(11, 8)");
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $table) {
            DB::statement("ALTER TABLE {$table} ALTER COLUMN commission_rate TYPE numeric(5, 2)");
        }
    }
};
