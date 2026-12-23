<?php

namespace Tests\Unit\Architecture;

use PHPUnit\Framework\TestCase;
use RecursiveDirectoryIterator;
use RecursiveIteratorIterator;

/**
 * TCK-3090 (ADR-0144 § 3) — `User::isSuperAdmin()` est l'IDENTITÉ : entrer dans la console, émettre un
 * jeton, coopter, juger une cible. Toute exception à la frontière d'agence se juge sur
 * `User::agitEnConsole()`, qui ne vaut que sous `/api/admin`. Sans ce recensement, le premier
 * `if ($user->isSuperAdmin()) return $query;` écrit ailleurs rouvre dans `/app` la vue de toutes les
 * agences, sans qu'aucun test de comportement ne le voie (il faut un super-admin, une route d'agence et
 * une seconde agence pour le constater).
 *
 * Ajouter un fichier ici, c'est affirmer que l'appel juge une identité, pas une vue.
 */
class IsSuperAdminRecensementTest extends TestCase
{
    /** @var array<string, string> fichier => pourquoi l'identité, et pas la vue */
    private const IDENTITE = [
        'app/Models/User.php' => 'définition, et `agitEnConsole()` qui la compose',
        'app/Http/Middleware/EnsureSuperAdmin.php' => 'entrer dans `/api/admin`',
        'app/Http/Middleware/EnsurePlatformAbility.php' => 'un opérateur ne touche pas un autre opérateur',
        'app/Services/Auth/SessionTokenIssuer.php' => 'la durée et la portée du jeton suivent le compte',
        'app/Services/Auth/SuperAdminCooptationService.php' => 'seul un super-admin coopte',
        'app/Services/Admin/UserSupportService.php' => 'la CIBLE est-elle super-admin (`$target`)',
    ];

    public function test_seuls_les_fichiers_d_identite_appellent_is_super_admin(): void
    {
        $racine = dirname(__DIR__, 3);
        $trouves = [];
        $fichiers = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($racine.'/app'));
        foreach ($fichiers as $fichier) {
            if (! $fichier->isFile() || $fichier->getExtension() !== 'php') {
                continue;
            }
            $source = (string) file_get_contents($fichier->getPathname());
            // L'appel, pas la mention : un docblock qui cite `User::isSuperAdmin()` ne compte pas.
            if (preg_match('/->isSuperAdmin\(\)/', $source) === 1) {
                $trouves[] = substr($fichier->getPathname(), strlen($racine) + 1);
            }
        }
        sort($trouves);

        $horsListe = array_values(array_diff($trouves, array_keys(self::IDENTITE)));
        $this->assertSame([], $horsListe, "Ces fichiers appellent `isSuperAdmin()` hors de la liste d'identité. "
            .'Une exception à la frontière d\'agence se juge sur `agitEnConsole()` (ADR-0144) ; une identité '
            .'s\'ajoute à `IDENTITE` avec son motif.');

        // Non-vacuité : la liste ne garde rien si plus personne n'appelle (un renommage, un déplacement).
        $perimes = array_values(array_diff(array_keys(self::IDENTITE), $trouves));
        $this->assertSame([], $perimes, 'Ces fichiers ne l\'appellent plus : les retirer de `IDENTITE`.');
    }
}
