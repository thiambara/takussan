<?php

namespace App\Support\Plateforme;

use App\Models\User;
use Closure;

/**
 * ADR-0144 § 1 — la vue plateforme est un fait de la REQUÊTE, pas du compte.
 *
 * Vrai quand la requête HTTP courante vise la console (`/api/admin` ou `/api/admin/*`), seul préfixe que le
 * proxy de `/super-admin` relaie. Hors requête HTTP (file, commande, planificateur), faux — sauf à
 * l'intérieur de {@see self::pendant()}, que seul un travail lancé depuis la console emploie.
 *
 * Ne se lit pas seul : {@see User::agitEnConsole()} y ajoute l'identité `super_admin`.
 */
final class ConsoleCourante
{
    private static int $profondeur = 0;

    public static function estActive(): bool
    {
        if (self::$profondeur > 0) {
            return true;
        }

        if (! app()->bound('request')) {
            return false;
        }

        return request()->is('api/admin', 'api/admin/*');
    }

    /**
     * Exécute `$travail` comme s'il venait de la console : un travail en file lancé par un geste de
     * `/api/admin` garde la vue plateforme, et l'enrobage le dit à l'endroit du code.
     *
     * @template T
     *
     * @param  Closure(): T  $travail
     * @return T
     */
    public static function pendant(Closure $travail): mixed
    {
        self::$profondeur++;
        try {
            return $travail();
        } finally {
            self::$profondeur--;
        }
    }
}
