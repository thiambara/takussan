<?php

namespace App\Services\Geo;

use App\Models\Enums\ReferentialStatus;
use Illuminate\Database\Query\Builder;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3664 (P312.07) — ce que des identifiants de quartier rangés dans une liste désignent aujourd'hui : la cible d'une fusion
 * à la place de sa source, les seuls approuvés (ADR-0062 § 5), et les propositions de `$auteurId` s'il est donné. Un
 * identifiant refusé, disparu ou proposé par un tiers est absent du résultat. Une requête, une étape de fusion.
 */
final class QuartiersCanoniques
{
    /**
     * @param  iterable<mixed>  $ids
     * @return array<int, array{id: int, name: string}> le quartier canonique, par identifiant demandé
     */
    public static function parId(iterable $ids, ?int $auteurId = null): array
    {
        $demandes = [];
        foreach ($ids as $id) {
            if (is_numeric($id)) {
                $demandes[(int) $id] = true;
            }
        }
        if ($demandes === []) {
            return [];
        }

        return DB::table('geo_neighborhoods as source')
            ->join('geo_neighborhoods as cible', fn (JoinClause $j) => $j->on('cible.id', '=', DB::raw('coalesce(source.merged_into_id, source.id)')))
            ->whereIn('source.id', array_keys($demandes))
            ->whereNull('cible.merged_into_id')
            ->where(fn (Builder $q) => $q
                ->where('cible.status', ReferentialStatus::Approved->value)
                ->when($auteurId !== null, fn (Builder $q) => $q->orWhere(fn (Builder $q) => $q
                    ->where('cible.status', ReferentialStatus::Pending->value)
                    ->where('cible.created_by_id', $auteurId))))
            ->get(['source.id as source_id', 'cible.id', 'cible.name'])
            ->mapWithKeys(fn (object $q) => [(int) $q->source_id => ['id' => (int) $q->id, 'name' => (string) $q->name]])
            ->all();
    }

    /**
     * La liste rangée, dans son ordre, sous sa forme canonique et sans doublon.
     *
     * @param  iterable<mixed>  $ids
     * @param  array<int, array{id: int, name: string}>  $parId  {@see self::parId()}
     * @return list<array{id: int, name: string}>
     */
    public static function liste(iterable $ids, array $parId): array
    {
        $liste = [];
        foreach ($ids as $id) {
            $quartier = is_numeric($id) ? ($parId[(int) $id] ?? null) : null;
            if ($quartier !== null) {
                $liste[$quartier['id']] ??= $quartier;
            }
        }

        return array_values($liste);
    }
}
