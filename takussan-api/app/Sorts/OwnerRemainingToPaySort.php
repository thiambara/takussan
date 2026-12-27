<?php

namespace App\Sorts;

use App\Services\Owners\OwnerDirectory;
use Illuminate\Database\Eloquent\Builder;
use Spatie\QueryBuilder\Sorts\Sort;

/**
 * TCK-2640 — `sort=-remaining_to_pay` du carnet des bailleurs : le reste à verser — TCK-2760 : le
 * solde cumulé au jour, plus le reste du mois courant —, qui n'est pas une colonne. Il se calcule pour TOUT le périmètre de la requête (pas la seule page)
 * par le relevé servi ({@see OwnerDirectory::balancesIn()}), puis se rejoue en SQL par un
 * `CASE` sur l'id, comme {@see SearchRelevanceSort} : la pagination reste celle de la base. Un
 * profil sans relevé (brouillon) passe en dernier dans les deux sens.
 */
class OwnerRemainingToPaySort implements Sort
{
    public function __invoke(Builder $query, bool $descending, string $property): void
    {
        // Vérification adverse de TCK-2640 — hors lecteur du relevé, le tri ne range que par id, dans
        // les deux sens : il ne dit rien des montants (et reste déterministe).
        if (! OwnerDirectory::readsMoney(request()->user())) {
            $query->orderBy('owner_profiles.id');

            return;
        }

        // P268.01 — le tri range par la devise de l'agence : deux devises ne se comparent pas sans conversion.
        $remaining = array_map(
            fn (array $balance): float => $balance['remaining_to_pay'],
            array_filter(app(OwnerDirectory::class)->balancesIn($query), fn ($balance) => $balance !== null),
        );
        if ($remaining === []) {
            return;
        }

        $bindings = [];
        foreach ($remaining as $id => $value) {
            array_push($bindings, (int) $id, (string) $value);
        }

        $query->orderByRaw(
            'CASE owner_profiles.id '.implode(' ', array_fill(0, count($remaining), 'WHEN ? THEN CAST(? AS numeric)')).' ELSE NULL END '
            .($descending ? 'DESC' : 'ASC').' NULLS LAST',
            $bindings,
        );
    }
}
