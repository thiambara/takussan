<?php

namespace App\Support;

/**
 * P301.04 (TCK-3651) — l'octet nul retiré d'une donnée reçue, valeurs et clés, à toute profondeur.
 *
 * PostgreSQL ne le garde pas : une colonne de texte coupe la valeur à cet octet sans erreur, et une colonne
 * `jsonb` refuse l'écriture (22P05). Personne n'en tape un : le retirer rend le texte entier.
 */
final class OctetNul
{
    public static function retirer(mixed $valeur): mixed
    {
        if (is_string($valeur)) {
            return str_replace("\0", '', $valeur);
        }
        if (! is_array($valeur)) {
            return $valeur;
        }

        $propre = [];
        foreach ($valeur as $cle => $element) {
            $propre[is_string($cle) ? str_replace("\0", '', $cle) : $cle] = self::retirer($element);
        }

        return $propre;
    }
}
