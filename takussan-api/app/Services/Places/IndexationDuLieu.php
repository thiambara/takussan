<?php

namespace App\Services\Places;

/**
 * TCK-3026 (ADR-0141 § 2) — les deux seuils d'indexation, en un seul endroit pour la page
 * (`show`) et pour le sitemap (`index`).
 */
final class IndexationDuLieu
{
    /** Une page de lieu s'indexe avec un texte relu publié OU au moins 3 annonces en ligne. */
    public const SEUIL_LIEU = 3;

    /** Une page lieu × contrat (× type) s'indexe à partir de 5 annonces en ligne. */
    public const SEUIL_FACETTE = 5;

    public static function lieuIndexable(bool $aUnTextePublie, array $compteurs): bool
    {
        return $aUnTextePublie || $compteurs['total'] >= self::SEUIL_LIEU;
    }

    /**
     * Les facettes indexables : `{contract, type|null, count}`, contrat seul puis contrat × type.
     *
     * @return list<array{contract: string, type: string|null, count: int}>
     */
    public static function facettes(array $compteurs): array
    {
        $facettes = [];
        foreach ($compteurs['contracts'] as $contrat => $c) {
            if ($c['total'] >= self::SEUIL_FACETTE) {
                $facettes[] = ['contract' => $contrat, 'type' => null, 'count' => $c['total']];
            }
            foreach ($c['types'] as $type => $n) {
                if ($n >= self::SEUIL_FACETTE) {
                    $facettes[] = ['contract' => $contrat, 'type' => $type, 'count' => $n];
                }
            }
        }

        return $facettes;
    }
}
