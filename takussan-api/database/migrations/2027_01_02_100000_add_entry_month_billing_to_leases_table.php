<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** ADR-0176 (TCK-4103) — `NULL` : un bail antérieur ou un renouvellement, dont l'échéancier garde sa règle. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('leases', function (Blueprint $table): void {
            $table->string('entry_month_billing', 10)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('leases', function (Blueprint $table): void {
            $table->dropColumn('entry_month_billing');
        });
    }
};
