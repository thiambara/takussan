<?php

namespace App\Services\Geo;

use App\Models\Address;
use App\Models\Enums\ReferentialStatus;
use App\Models\User;
use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Validation\Rule;

/**
 * TCK-633 — les deux identifiants géographiques d'une adresse, mêmes règles à la création et à la
 * modification d'un bien. Un quartier se désigne par identifiant s'il est approuvé, ou s'il est
 * une proposition DE L'APPELANT — jamais la proposition d'un autre, qu'il ne voit pas.
 *
 * TCK-3656 — deux précisions : l'adresse modifiée garde la proposition qu'elle porte déjà, quel qu'en soit l'auteur
 * (l'API vient de la rendre) ; un quartier fusionné se juge par sa cible, que {@see GeoAddressCanonicalizer} écrira.
 */
final class GeoAddressRules
{
    /**
     * @param  Address|null  $actuelle  l'adresse que l'écriture modifie ; `null` à la création
     * @return array<string, list<mixed>>
     */
    public static function regles(?User $user, mixed $villeId, bool $partiel, ?Address $actuelle = null): array
    {
        $base = $partiel ? ['sometimes', 'nullable'] : ['nullable'];
        $ville = is_numeric($villeId) ? (int) $villeId : null;

        return [
            'address.geo_city_id' => [...$base, 'integer', Rule::exists('geo_cities', 'id')],
            'address.geo_neighborhood_id' => [
                ...$base,
                'integer',
                Rule::exists('geo_neighborhoods', 'id')->where(self::designable($user, $ville, $actuelle?->geo_neighborhood_id)),
            ],
        ];
    }

    /**
     * Les quartiers que `$user` peut désigner par identifiant, dans `$ville` si elle est donnée. Une étape de fusion
     * suffit : {@see GeoNeighborhoodModeration::fusionner()} ne laisse jamais de chaîne.
     *
     * @return Closure(Builder): void
     */
    public static function designable(?User $user, ?int $ville = null, ?int $dejaPorte = null): Closure
    {
        $direct = function (Builder $q) use ($user, $ville, $dejaPorte): void {
            $q->whereNull('merged_into_id')
                ->when($ville !== null, fn (Builder $q) => $q->where('geo_city_id', $ville))
                ->where(function (Builder $q) use ($user, $dejaPorte): void {
                    $q->where('status', ReferentialStatus::Approved->value);
                    if ($user !== null || $dejaPorte !== null) {
                        $q->orWhere(fn (Builder $q) => $q
                            ->where('status', ReferentialStatus::Pending->value)
                            ->where(fn (Builder $q) => $q
                                ->when($user !== null, fn (Builder $q) => $q->orWhere('created_by_id', $user?->id))
                                ->when($dejaPorte !== null, fn (Builder $q) => $q->orWhere('id', $dejaPorte))));
                    }
                });
        };

        return function (Builder $q) use ($direct): void {
            $q->where(fn (Builder $q) => $q
                ->where($direct)
                ->orWhereIn('merged_into_id', fn (Builder $cible) => $direct($cible->select('id')->from('geo_neighborhoods'))));
        };
    }
}
