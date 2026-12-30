<?php

namespace App\Services\Public;

use App\Models\Profiles\AgentProfile;
use App\Services\Geo\QuartiersCanoniques;

/**
 * TCK-2518 — ce que l'annuaire public dit d'un agent au-delà de son portefeuille : ses langues, ses
 * quartiers et son délai de réponse habituel. Une seule forme pour l'index et la fiche.
 *
 * Les langues sortent en CODES (le libellé est celui du front, principe n° 5) ; les quartiers en
 * identifiants ET en noms du référentiel — un nom de quartier est une donnée, pas un texte
 * d'interface, et le front n'a pas à relire le référentiel pour cinq noms. Un code hors de la liste
 * de `directory.languages`, ou un quartier retiré du référentiel, est sauté, jamais émis. TCK-3664 : de même pour un quartier
 * refusé ou en attente (ADR-0062 § 5) ; un quartier fusionné sort sous sa cible, une fois.
 */
final class AgentDirectoryFacts
{
    /**
     * Les quartiers publics que ces profils désignent, par identifiant rangé (une requête).
     *
     * @param  iterable<AgentProfile>  $profils
     * @return array<int, array{id: int, name: string}>
     */
    public static function quartiers(iterable $profils): array
    {
        $ids = [];
        foreach ($profils as $profil) {
            array_push($ids, ...array_values((array) ($profil->neighborhood_ids ?? [])));
        }

        return QuartiersCanoniques::parId($ids);
    }

    /**
     * @param  array<int, array{id: int, name: string}>  $quartiers  {@see self::quartiers()}
     * @return array{languages: list<string>, neighborhood_ids: list<int>, neighborhoods: list<array{id: int, name: string}>, median_response_minutes: int|null}
     */
    public static function pour(?AgentProfile $profil, array $quartiers): array
    {
        $connues = (array) config('directory.languages', []);
        $langues = array_values(array_filter(
            (array) ($profil?->languages ?? []),
            fn ($code) => is_string($code) && in_array($code, $connues, true),
        ));

        $voisins = QuartiersCanoniques::liste((array) ($profil?->neighborhood_ids ?? []), $quartiers);

        return [
            'languages' => $langues,
            'neighborhood_ids' => array_column($voisins, 'id'),
            'neighborhoods' => $voisins,
            'median_response_minutes' => $profil?->median_response_minutes,
        ];
    }
}
