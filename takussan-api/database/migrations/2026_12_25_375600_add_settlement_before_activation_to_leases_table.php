<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * ADR-0152 (P324.01, TCK-3756) — ce que l'agence déclare à l'activation d'un bail déjà commencé : le dernier mois de loyer réglé
 * avant Takussan (son premier jour ; `null` : aucun), la caution déjà versée, le loyer des mois d'arriéré, l'auteur et la date.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('leases', function (Blueprint $table): void {
            $table->date('rent_settled_until')->nullable();
            $table->boolean('deposit_settled')->default(false);
            $table->decimal('arrears_rent', 14, 2)->nullable();
            $table->foreignId('settlement_declared_by_id')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('settlement_declared_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('leases', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('settlement_declared_by_id');
            $table->dropColumn(['rent_settled_until', 'deposit_settled', 'arrears_rent', 'settlement_declared_at']);
        });
    }
};
