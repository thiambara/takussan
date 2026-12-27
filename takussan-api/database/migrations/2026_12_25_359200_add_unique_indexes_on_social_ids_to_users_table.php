<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * P296.10 (TCK-3592) — un identifiant Google ou Facebook ne désigne qu'un compte, et le retour du fournisseur le trouve
 * sans parcourir la table. Partiels : la plupart des comptes n'en ont pas.
 *
 * S'arrête sur un doublon sans rien effacer : le relevé et la suite sont dans
 * `docs/deploiement/actions/2026-12-25-doublons-google-et-facebook.md`.
 */
return new class extends Migration
{
    private const COLONNES = ['google_id', 'facebook_id'];

    public function up(): void
    {
        $doublons = [];
        foreach (self::COLONNES as $colonne) {
            $n = DB::table('users')->whereNotNull($colonne)->groupBy($colonne)->havingRaw('count(*) > 1')->select($colonne)->get()->count();
            if ($n > 0) {
                $doublons[] = "{$colonne} : {$n}";
            }
        }
        if ($doublons !== []) {
            throw new RuntimeException(
                'Identifiants portés par plusieurs comptes ('.implode(', ', $doublons).'). Rien n\'a été modifié : '
                .'voir docs/deploiement/actions/2026-12-25-doublons-google-et-facebook.md.',
            );
        }

        foreach (self::COLONNES as $colonne) {
            DB::statement("CREATE UNIQUE INDEX users_{$colonne}_unique ON users ({$colonne}) WHERE {$colonne} IS NOT NULL");
        }
    }

    public function down(): void
    {
        foreach (self::COLONNES as $colonne) {
            DB::statement("DROP INDEX IF EXISTS users_{$colonne}_unique");
        }
    }
};
