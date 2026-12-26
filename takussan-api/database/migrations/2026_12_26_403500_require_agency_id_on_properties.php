<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * TCK-4035 (P341.08 ; ADR-0157, points 1 à 4) — un bien appartient toujours à une agence.
 *
 * Chaque bien sans agence, lignes supprimées comprises, rejoint d'abord l'espace `individual` dont son auteur est
 * l'administrateur principal. Un auteur sans espace, ou qui en a plusieurs : la migration s'arrête en nommant les
 * biens, avant toute écriture. Titulaire, statut et visibilité ne bougent pas (écriture hors Eloquent, sans l'observer) ;
 * le rattachement est journalisé dans la forme d'une modification d'attribut, et `properties_count` compte, comme
 * `PropertyObserver`, les seuls biens non supprimés.
 *
 * Puis la colonne devient obligatoire, et détruire une agence qui a un bien est refusé par la base.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::transaction(function (): void {
            $this->rattacher();

            Schema::table('properties', function (Blueprint $table): void {
                $table->dropForeign(['agency_id']);
            });
            DB::statement('ALTER TABLE properties ALTER COLUMN agency_id SET NOT NULL');
            Schema::table('properties', function (Blueprint $table): void {
                $table->foreign('agency_id')->references('id')->on('agencies')->restrictOnDelete();
            });
        });
    }

    /** Rend la colonne nullable et l'ancienne clé. Le rattachement reste : l'espace de l'auteur est la bonne agence. */
    public function down(): void
    {
        Schema::table('properties', function (Blueprint $table): void {
            $table->dropForeign(['agency_id']);
        });
        DB::statement('ALTER TABLE properties ALTER COLUMN agency_id DROP NOT NULL');
        Schema::table('properties', function (Blueprint $table): void {
            $table->foreign('agency_id')->references('id')->on('agencies')->nullOnDelete();
        });
    }

    private function rattacher(): void
    {
        $orphelins = DB::table('properties')->whereNull('agency_id')->orderBy('id')->lockForUpdate()->get(['id', 'user_id', 'deleted_at']);
        if ($orphelins->isEmpty()) {
            return;
        }

        $espaces = DB::table('agencies')
            ->where('kind', 'individual')
            ->whereNull('deleted_at')
            ->whereIn('primary_admin_id', $orphelins->pluck('user_id')->unique()->all())
            ->get(['id', 'primary_admin_id'])
            ->groupBy('primary_admin_id');

        $sansEspace = $orphelins->filter(fn (object $bien): bool => $espaces->get($bien->user_id)?->count() !== 1);
        if ($sansEspace->isNotEmpty()) {
            throw new RuntimeException(sprintf(
                'Biens sans agence, dont l\'auteur n\'a pas un espace individuel, et un seul : %s. Rien n\'a été écrit (ADR-0157, point 3).',
                $sansEspace->map(fn (object $bien): string => "#{$bien->id} (auteur #{$bien->user_id})")->implode(', '),
            ));
        }

        $maintenant = now();
        foreach ($orphelins as $bien) {
            $agence = (int) $espaces->get($bien->user_id)->first()->id;

            DB::table('properties')->where('id', $bien->id)->update(['agency_id' => $agence, 'updated_at' => $maintenant]);
            if ($bien->deleted_at === null) {
                DB::table('agencies')->where('id', $agence)->increment('properties_count');
            }
            DB::table('activity_log')->insert([
                'log_name' => 'Property',
                'description' => 'updated',
                'event' => 'updated',
                'subject_type' => 'App\\Models\\Property',
                'subject_id' => $bien->id,
                'agency_id' => $agence,
                'attribute_changes' => json_encode(['attributes' => ['agency_id' => $agence], 'old' => ['agency_id' => null]]),
                'properties' => json_encode(['source' => 'ADR-0157']),
                'created_at' => $maintenant,
                'updated_at' => $maintenant,
            ]);
        }
    }
};
