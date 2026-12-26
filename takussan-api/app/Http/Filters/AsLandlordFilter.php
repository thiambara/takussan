<?php

namespace App\Http\Filters;

use App\Services\Property\BailleurDuBien;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\SoftDeletingScope;
use Spatie\QueryBuilder\Filters\Filter;

/**
 * TCK-3952 (P342.06) — `filter[as_landlord]=1` : les seules lignes d'un bien dont je suis le bailleur
 * ({@see BailleurDuBien}). La portée de lecture d'un membre du personnel ajoute toute son agence ;
 * l'accueil du bailleur, lui, ne montre que ses biens.
 *
 * Le filtre ne fait que restreindre la portée de la liste, qui juge seule le bien en corbeille : il le
 * lit donc corbeille comprise.
 */
class AsLandlordFilter implements Filter
{
    public function __invoke(Builder $query, mixed $value, string $property): void
    {
        $user = request()->user();
        if ($user === null || ! filter_var($value, FILTER_VALIDATE_BOOLEAN)) {
            return;
        }

        $query->whereHas('property', fn (Builder $p) => BailleurDuBien::restreindre(
            $p->withoutGlobalScope(SoftDeletingScope::class), $user,
        ));
    }
}
