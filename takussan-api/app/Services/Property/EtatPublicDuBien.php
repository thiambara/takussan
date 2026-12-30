<?php

namespace App\Services\Property;

use App\Models\Enums\PropertyStatus;
use App\Models\Property;
use Illuminate\Database\Eloquent\Builder as EloquentBuilder;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-598 (V10, contrainte 10) — ce que devient un bien dont la fiche ne s'affiche plus : loué,
 * vendu, ou retiré. Sert `GET /api/public/properties/{slug}/status`.
 *
 * ────────────────────────────────────────────────────────────────────────────────────────────
 * LE PRÉDICAT D'ÉLIGIBILITÉ COMPOSE `scopePublic()`, IL NE LE RECOPIE PAS
 * ────────────────────────────────────────────────────────────────────────────────────────────
 *
 * Un bien a droit à un état s'il satisfait TOUS les critères de `scopePublic()` sauf le statut
 * (`visibility`, `is_test`, `published_at`, et l'agence active de TCK-600). Les
 * recopier ici ferait diverger les deux prédicats au premier critère ajouté — exactement le défaut
 * des six portefeuilles de V15.
 *
 * Le scope n'est pas découpable sans le réécrire (il appartient à TCK-600). On l'applique donc tel
 * quel à une copie de la ligne **dont seul le statut est remplacé** par `available` :
 *
 *     SELECT (jsonb_populate_record(NULL::properties, to_jsonb(p) || '{"status":"available"}')).*
 *     FROM properties p WHERE p.slug = ?
 *
 * La sous-requête porte l'alias `properties` : toute condition du scope — colonne nue, colonne
 * qualifiée, `whereHas` corrélé sur `properties.agency_id` — s'y applique comme à la table. Le
 * statut est le SEUL critère neutralisé, et le jour où `scopePublic()` gagne un critère, cet état
 * le gagne aussi sans une ligne de plus.
 *
 * Le statut réel décide ensuite, et ce sont des CODES (le front traduit) :
 *
 *   · brouillon, en attente de modération, refusé → `null` (404) : la mécanique de modération ne
 *     fuit pas (TCK-335), et la réponse est celle d'un slug inconnu ;
 *   · loué → `rented`, vendu → `sold` ;
 *   · archivé, en maintenance, indisponible → `withdrawn` ;
 *   · tout statut que la fiche sert → `available`.
 *
 * TCK-3022 (ADR-0141 § 4) — `gone` : un bien retiré dont la sortie du public (`left_public_at`,
 * posée par `Property::booted()`) remonte à plus de {@see JOURS_AVANT_LE_DEPART} jours. Le front
 * sert alors la même page en 410 au lieu de 200. Jamais pour `available` (AC2), jamais sans date :
 * le doute sert la page.
 */
final class EtatPublicDuBien
{
    /** Ces statuts n'ont jamais été une annonce, ou ne doivent pas dire qu'ils en sont une. */
    private const JAMAIS_ANNONCES = [
        PropertyStatus::Draft,
        PropertyStatus::PendingReview,
        PropertyStatus::Rejected,
    ];

    private const RETIRES = [
        PropertyStatus::Archived,
        PropertyStatus::UnderMaintenance,
        PropertyStatus::Unavailable,
    ];

    public const MAX_SIMILAIRES = 6;

    public const JOURS_AVANT_LE_DEPART = 30;

    /** @return array{property: Property, state: string, gone: bool}|null */
    public function pour(string $slug): ?array
    {
        $property = Property::query()
            ->with('address')
            ->where('slug', $slug)
            ->whereNotIn('status', self::JAMAIS_ANNONCES)
            ->first();

        if ($property === null || ! $this->eligible($slug)) {
            return null;
        }

        $state = $this->etat($property->status);

        return ['property' => $property, 'state' => $state, 'gone' => $this->parti($state, $property)];
    }

    /** TCK-3781 (P327.07) — la page publique s'ouvre-t-elle ? Lit la base : pour une fiche, jamais pour une ligne de liste. */
    public function aUnePage(?Property $property): bool
    {
        return $property?->slug !== null && $this->pour($property->slug) !== null;
    }

    /**
     * TCK-4064 (P364.02) — la même question pour une page de lignes, en une requête : `has_public_page` se pose sur chaque bien.
     *
     * @param  iterable<Property|null>  $biens
     */
    public function marquer(iterable $biens): void
    {
        $biens = collect($biens)->filter();
        if ($biens->isEmpty()) {
            return;
        }

        $ouverts = $this->auStatutNeutralise(fn (Builder $q) => $q
            ->whereIn('p.id', $biens->map(fn (Property $bien): int => (int) $bien->getKey())->unique()->values()->all())
            ->whereNotNull('p.slug')
            ->whereNotIn('p.status', array_map(static fn (PropertyStatus $s): string => $s->value, self::JAMAIS_ANNONCES)))
            ->pluck('id')->flip();

        $biens->each(fn (Property $bien) => $bien->markPublicPage($ouverts->has((int) $bien->getKey())));
    }

    private function parti(string $state, Property $property): bool
    {
        return $state !== 'available'
            && $property->left_public_at !== null
            && $property->left_public_at->lte(now()->subDays(self::JOURS_AVANT_LE_DEPART));
    }

    private function eligible(string $slug): bool
    {
        return $this->auStatutNeutralise(fn (Builder $q) => $q->where('p.slug', $slug))->exists();
    }

    /**
     * Les biens choisis par `$lesquels` (alias `p`) qui seraient publics si leur statut l'était.
     *
     * @param  callable(Builder): mixed  $lesquels
     * @return EloquentBuilder<Property>
     */
    private function auStatutNeutralise(callable $lesquels): EloquentBuilder
    {
        $lignes = DB::table('properties as p')
            ->selectRaw('(jsonb_populate_record(NULL::properties, to_jsonb(p) || ?::jsonb)).*', [
                json_encode(['status' => PropertyStatus::Available->value]),
            ])
            ->tap($lesquels);

        return Property::query()->fromSub($lignes, 'properties')->public();
    }

    private function etat(?PropertyStatus $status): string
    {
        return match (true) {
            $status === PropertyStatus::Rented => 'rented',
            $status === PropertyStatus::Sold => 'sold',
            in_array($status, self::RETIRES, true) => 'withdrawn',
            default => 'available',
        };
    }
}
