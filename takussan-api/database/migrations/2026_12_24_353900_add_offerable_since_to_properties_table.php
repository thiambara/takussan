<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-3539 (P299.04) — l'instant où un bien est devenu proposable à un prospect : libéré, sorti du brouillon, des
 * travaux ou de l'indisponibilité, ou approuvé pour la première fois. Écrite par `Property::booted()` seul.
 *
 * Aucune reprise : la date d'un retour passé n'est gardée nulle part, et nul ne serait annoncé à tort.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('properties', function (Blueprint $table) {
            $table->timestamp('offerable_since')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('properties', function (Blueprint $table) {
            $table->dropColumn('offerable_since');
        });
    }
};
