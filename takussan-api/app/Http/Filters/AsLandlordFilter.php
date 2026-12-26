<?php

namespace App\Http\Filters;

use App\Services\Property\BailleurDuBien;
use Illuminate\Database\Eloquent\Builder;
use Spatie\QueryBuilder\Filters\Filter;

/**
 * TCK-3952 (P342.06) — `filter[as_landlord]=1` : les seules lignes d'un bien dont je suis le bailleur
 * ({@see BailleurDuBien}). La portée de lecture d'un membre du personnel ajoute toute son agence ;
 * l'accueil du bailleur, lui, ne montre que ses biens.
 *
 * Sans colonne, la règle se lit sur le bien de la ligne ; TCK-3958 (P342.09) — avec elle, sur la ligne
 * même : `user_id` d'un bien, `landlord_id` d'un bail. Le filtre ne fait que restreindre la portée.
 */
class AsLandlordFilter implements Filter
{
    public function __construct(private readonly ?string $colonne = null) {}

    public function __invoke(Builder $query, mixed $value, string $property): void
    {
        $user = request()->user();
        if ($user === null || ! filter_var($value, FILTER_VALIDATE_BOOLEAN)) {
            return;
        }

        if ($this->colonne === null) {
            BailleurDuBien::restreindreParLeBien($query, $user);

            return;
        }

        BailleurDuBien::restreindre($query, $user, $query->qualifyColumn($this->colonne), $query->qualifyColumn('agency_id'));
    }
}
