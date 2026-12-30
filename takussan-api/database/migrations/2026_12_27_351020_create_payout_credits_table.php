<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * P351.01 et P351.03 (TCK-4051 ; ADR-0159, points 3 et 5) — ce que l'agence doit au bailleur hors d'une pièce encaissée :
 * la commission déjà retenue d'un encaissement annulé, et ce qu'elle a gardé d'un acompte qu'il a rendu lui-même.
 *
 * - `payout_credits` : la somme due, portée en entier par le reversement suivant (`payout_id`), rendue si celui-ci est
 *   annulé ou échoue ;
 * - `payouts.credit_amount` : leur total sur un reversement, compris dans `net_amount` ;
 * - `payout_clawbacks.source_payout_id` devient facultatif : une commission se reprend sans reversement d'origine.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payout_credits', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('agency_id')->constrained('agencies')->cascadeOnDelete();
            $table->foreignId('landlord_id')->constrained('users')->cascadeOnDelete();
            $table->morphs('payment', 'payout_credits_payment_idx');
            $table->string('part', 20);
            $table->foreignId('payout_clawback_id')->nullable()->constrained('payout_clawbacks')->nullOnDelete();
            $table->decimal('amount', 14, 2);
            $table->string('currency', 3);
            $table->timestamp('credited_at');
            $table->foreignId('payout_id')->nullable()->constrained('payouts')->nullOnDelete();
            $table->timestamps();

            $table->index(['agency_id', 'landlord_id'], 'payout_credits_agency_landlord_idx');
            $table->index('payout_id', 'payout_credits_payout_idx');
            $table->index('payout_clawback_id', 'payout_credits_clawback_idx');
        });
        Schema::table('payouts', function (Blueprint $table): void {
            $table->decimal('credit_amount', 14, 2)->nullable();
        });
        Schema::table('payout_clawbacks', function (Blueprint $table): void {
            $table->unsignedBigInteger('source_payout_id')->nullable()->change();
        });
    }

    public function down(): void
    {
        // Une commission reprise n'a pas de reversement d'origine : elle ne tient pas dans l'ancien schéma.
        DB::table('payout_clawbacks')->whereNull('source_payout_id')->delete();
        Schema::table('payout_clawbacks', function (Blueprint $table): void {
            $table->unsignedBigInteger('source_payout_id')->nullable(false)->change();
        });
        Schema::table('payouts', function (Blueprint $table): void {
            $table->dropColumn('credit_amount');
        });
        Schema::dropIfExists('payout_credits');
    }
};
