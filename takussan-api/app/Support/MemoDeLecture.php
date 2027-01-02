<?php

namespace App\Support;

use App\Http\Middleware\OuvrirLeMemoDeLecture;
use Closure;

/**
 * TCK-4104 (ADR-0177) — ce qu'une requête de LECTURE a déjà demandé à la base, gardé jusqu'à sa fin.
 *
 * Une liste juge ses lignes une à une, et chaque jugement reposait les mêmes questions d'appartenance
 * (« cet utilisateur est-il personnel de cette agence ? ») : 102 fois la même sur `GET /api/conversations`.
 *
 * Il ne s'ouvre que pour un `GET` ou un `HEAD` ({@see OuvrirLeMemoDeLecture}) et se ferme avec la requête. Partout
 * ailleurs (écriture, file de jobs, commande, appel direct d'un test), il est fermé et {@see self::retenir()} n'est
 * qu'un appel de la fermeture : une écriture qui change un profil puis le rejuge relit toujours la base.
 */
final class MemoDeLecture
{
    /** @var array<string, mixed>|null `null` : fermé */
    private static ?array $valeurs = null;

    public static function ouvrir(): void
    {
        self::$valeurs = [];
    }

    public static function fermer(): void
    {
        self::$valeurs = null;
    }

    public static function ouvert(): bool
    {
        return self::$valeurs !== null;
    }

    /** Ce que la requête a déjà lu sous cette clé ; `null` si rien, ou si le mémo est fermé. */
    public static function dejaLu(string $cle): mixed
    {
        return self::$valeurs[$cle] ?? null;
    }

    /**
     * @template T
     *
     * @param  Closure(): T  $lire
     * @return T
     */
    public static function retenir(string $cle, Closure $lire): mixed
    {
        if (self::$valeurs === null) {
            return $lire();
        }

        if (! array_key_exists($cle, self::$valeurs)) {
            $valeur = $lire();
            // La lecture a pu fermer le mémo (une sous-requête) : ne pas le rouvrir à moitié.
            if (self::$valeurs === null) {
                return $valeur;
            }
            self::$valeurs[$cle] = $valeur;
        }

        return self::$valeurs[$cle];
    }
}
