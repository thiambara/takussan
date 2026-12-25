<?php

namespace App\Services\Lease;

use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Lease;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * ADR-0148 (P281.02, TCK-3479) — un bien n'a qu'un bail en cours à la fois. La création PRÉVIENT
 * (`LeaseDefaults`, `ongoing_leases`), toute activation REFUSE, sous le verrou du bien.
 *
 * La règle juge le bien du bail, ni ses parents ni ses enfants : une colocation à baux séparés se saisit par chambre
 * (`properties.parent_id`). Une vente (`LeaseType::Sale`) n'occupe pas le logement : elle ne refuse aucun bail et aucun ne la
 * refuse ; seule une AUTRE vente `active` du bien la refuse (amendement du 2026-12-25, P300.09).
 */
final class BauxEnCours
{
    /** La fin effective d'un bail : celle du préavis quand il est `terminating`, sinon son terme ; `null`, sans fin. */
    public const FIN_EFFECTIVE_SQL = "CASE WHEN status = '".LeaseStatus::Terminating->value."' AND early_termination_effective_date IS NOT NULL"
        .' THEN early_termination_effective_date ELSE end_date END';

    /** @return Builder<Lease> les baux `active` ou `terminating` du bien, du plus ancien au plus récent */
    public static function duBien(int $propertyId): Builder
    {
        return Lease::query()
            ->where('property_id', $propertyId)
            ->whereIn('status', Lease::ONGOING_STATUSES)
            ->where('type', '!=', LeaseType::Sale->value)
            ->orderBy('start_date')
            ->orderBy('id');
    }

    /**
     * TCK-3610 (P300.09) — les ventes signées du bien, sans égard à leurs dates : un bien ne se vend qu'une fois.
     *
     * @return Builder<Lease>
     */
    public static function ventesActives(int $propertyId): Builder
    {
        return Lease::query()
            ->where('property_id', $propertyId)
            ->where('status', LeaseStatus::Active->value)
            ->where('type', LeaseType::Sale->value)
            ->orderBy('start_date')
            ->orderBy('id');
    }

    /**
     * TCK-3606 (P300.03, ADR-0041, amendement du 2026-12-25) — les baux en cours qui prennent une nuit de `[debut, fin)`,
     * leur fin effective comprise ; sans fin, toutes les nuits à partir de leur début.
     *
     * @return Builder<Lease>
     */
    public static function surLesNuits(int $propertyId, CarbonInterface $debut, CarbonInterface $fin): Builder
    {
        return self::duBien($propertyId)
            ->whereDate('start_date', '<', $fin->toDateString())
            ->where(fn (Builder $q) => $q
                ->whereRaw('('.self::FIN_EFFECTIVE_SQL.') IS NULL')
                ->orWhereRaw('('.self::FIN_EFFECTIVE_SQL.') >= ?', [$debut->toDateString()]));
    }

    /**
     * TCK-3536 — les baux en vigueur, commencés ou à venir, dont la fin effective n'est pas passée. Un bail que la
     * tâche nocturne n'a pas encore dit échu n'en est plus un.
     *
     * @return Builder<Lease>
     */
    public static function enVigueur(): Builder
    {
        return Lease::query()
            ->whereIn('status', Lease::ONGOING_STATUSES)
            ->where('type', '!=', LeaseType::Sale->value)
            ->where(fn (Builder $q) => $q
                ->whereRaw('('.self::FIN_EFFECTIVE_SQL.') IS NULL')
                ->orWhereRaw('('.self::FIN_EFFECTIVE_SQL.') >= ?', [now()->toDateString()]));
    }

    /**
     * TCK-3544 (P300.10) — les biens qu'un bail occupe aujourd'hui, et jusqu'à quand : `[property_id => 'Y-m-d' | null]`,
     * `null` pour un bail sans fin. Une requête pour toute une page ; un bien absent est libre.
     *
     * @param  list<int>  $propertyIds
     * @return array<int, ?string>
     */
    public static function occupesJusquAu(array $propertyIds): array
    {
        return self::enVigueur()
            ->whereIn('property_id', $propertyIds)
            ->whereDate('start_date', '<=', now()->toDateString())
            ->orderBy('start_date')->orderBy('id')
            ->get(['id', 'property_id', 'status', 'end_date', 'early_termination_effective_date'])
            ->mapWithKeys(fn (Lease $bail) => [(int) $bail->property_id => self::finEffective($bail)?->toDateString()])
            ->all();
    }

    public static function finEffective(Lease $bail): ?CarbonInterface
    {
        return $bail->status === LeaseStatus::Terminating
            ? $bail->early_termination_effective_date ?? $bail->end_date
            : $bail->end_date;
    }

    /**
     * Refuse (409) l'entrée en vigueur de `$bail` si un autre bail en cours du bien partage un jour avec lui, le bail
     * qu'il renouvelle excepté ; une vente, si une autre est déjà signée. L'appelant tient le verrou du BIEN : sans lui, deux activations simultanées passent.
     */
    public static function refuserUnSecond(Lease $bail): void
    {
        abort_code_if(self::placePrise($bail), 409, $bail->type === LeaseType::Sale ? 'lease.property_already_sold' : 'lease.property_already_leased');
    }

    /**
     * TCK-3774 (P326.03) — la même règle pour qui annule une rupture, sous le même verrou : le contrat en préavis ne revient
     * pas quand un autre a pris sa place. Un refus propre : il ne s'agit plus d'activer, et ses dates ne se changent pas.
     */
    public static function refuserLeRetour(Lease $bail): void
    {
        abort_code_if(self::placePrise($bail), 409, $bail->type === LeaseType::Sale ? 'lease.notice_cancel_property_sold' : 'lease.notice_cancel_property_leased');
    }

    /** Un autre contrat du bien empêche-t-il `$bail` d'être en vigueur ? Hors verrou, un indice pour l'écran, jamais une garde. */
    public static function placePrise(Lease $bail): bool
    {
        if ($bail->type === LeaseType::Sale) {
            return self::ventesActives((int) $bail->property_id)
                ->when($bail->exists, fn (Builder $q) => $q->whereKeyNot($bail->getKey()))
                ->when($bail->renewed_from_lease_id !== null, fn (Builder $q) => $q->whereKeyNot($bail->renewed_from_lease_id))
                ->exists();
        }

        return self::duBien((int) $bail->property_id)
            ->when($bail->exists, fn (Builder $q) => $q->whereKeyNot($bail->getKey()))
            ->when($bail->renewed_from_lease_id !== null, fn (Builder $q) => $q->whereKeyNot($bail->renewed_from_lease_id))
            ->when($bail->end_date !== null, fn (Builder $q) => $q->whereDate('start_date', '<=', $bail->end_date->toDateString()))
            ->where(fn (Builder $q) => $q
                ->whereRaw('('.self::FIN_EFFECTIVE_SQL.') IS NULL')
                ->orWhereRaw('('.self::FIN_EFFECTIVE_SQL.') >= ?', [$bail->start_date->toDateString()]))
            ->exists();
    }
}
