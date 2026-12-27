<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3750 (P320.05) — l'instant où une facture a été réglée, posé une seule fois par la passerelle et par
 * `InvoiceService::markPaid`.
 *
 * Aucune reprise : la date d'un règlement passé n'est gardée nulle part, et n'est pas inventée.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->timestamp('paid_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('invoices', function (Blueprint $table) {
            $table->dropColumn('paid_at');
        });
    }
};
