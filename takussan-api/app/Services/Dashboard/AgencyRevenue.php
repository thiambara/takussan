<?php

namespace App\Services\Dashboard;

use App\Models\BookingPayment;
use App\Models\LeasePayment;
use App\Services\Payments\AmountsByCurrency;
use DateTimeInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-3080 (audit 09, chantier A) — le « Revenu 30 j » d'une agence, en UNE fonction : la tuile de la fiche
 * (`AgencyDetailController::health`) et la colonne de la liste des agences (`revenue_30d`, tri `-revenue_30d`)
 * lisent la même sous-requête, corrélée sur `agencies.id`.
 *
 * C'est l'*Encaissé* d'ADR-0057 § 2, lu par {@see CollectedPayments} (P198.02, TCK-2032) : loyers payés de type
 * revenu nets de remboursement, réservations payées hors caution nettes de remboursement, pénalités de retard
 * réglées (datées par leur règlement, P206.02). Les lignes supprimées en douceur sont écartées (Eloquent), et les
 * jointures écartent baux, réservations et biens supprimés. Ce que le bailleur a reçu lui-même n'y compte pas (ADR-0159).
 */
final class AgencyRevenue
{
    /**
     * La sous-requête scalaire du revenu encaissé depuis `$since`, corrélée sur `agencies.id` de la requête
     * englobante. Rend un `numeric` (jamais `NULL`). P268.06 — dans la devise de l'agence : les autres se lisent
     * par {@see self::otherCurrencies()}, sans somme commune.
     */
    public static function since(DateTimeInterface $since): QueryBuilder
    {
        $leases = CollectedPayments::recuesParLAgence(CollectedPayments::leaseIncome(self::leasePayments()))
            ->whereColumn('lease_payments.currency', 'agencies.currency')
            ->where('lease_payments.paid_at', '>=', $since)
            ->toBase()
            ->selectRaw('COALESCE(SUM('.CollectedPayments::LEASE_NET_SQL.'), 0)');

        $lateFees = CollectedPayments::recuesParLAgence(CollectedPayments::lateFeeIncome(self::leasePayments()), 'late_fee_received_by_landlord')
            ->whereColumn('lease_payments.currency', 'agencies.currency')
            ->where('lease_payments.late_fee_paid_at', '>=', $since)
            ->toBase()
            ->selectRaw('COALESCE(SUM('.CollectedPayments::LATE_FEE_NET_SQL.'), 0)');

        $bookings = CollectedPayments::recuesParLAgence(CollectedPayments::bookingIncome(self::bookingPayments()))
            ->whereColumn('booking_payments.currency', 'agencies.currency')
            ->where('booking_payments.paid_at', '>=', $since)
            ->toBase()
            ->selectRaw('COALESCE(SUM('.CollectedPayments::BOOKING_NET_SQL.'), 0)');

        return DB::query()->selectRaw(
            "({$leases->toSql()}) + ({$lateFees->toSql()}) + ({$bookings->toSql()})",
            [...$leases->getBindings(), ...$lateFees->getBindings(), ...$bookings->getBindings()],
        );
    }

    /**
     * P268.06 — le même revenu dans les devises AUTRES que celle de l'agence, pour une page d'agences, en une
     * requête. Une agence qui n'encaisse que dans sa devise n'y est pas. Chaînes décimales (principe 3).
     *
     * @param  list<int>  $agencyIds
     * @return array<int, array{other_currencies?: list<array<string, string>>}> par agence, à étaler
     */
    public static function otherCurrencies(array $agencyIds, DateTimeInterface $since, string $key): array
    {
        $leases = CollectedPayments::recuesParLAgence(CollectedPayments::leaseIncome(self::leasePayments(false)->join('agencies', 'agencies.id', '=', 'leases.agency_id')))
            ->whereColumn('lease_payments.currency', '!=', 'agencies.currency')
            ->where('lease_payments.paid_at', '>=', $since)
            ->whereIn('agencies.id', $agencyIds)
            ->toBase()
            ->selectRaw('agencies.id AS agency_id, lease_payments.currency, '.CollectedPayments::LEASE_NET_SQL.' AS v');

        $lateFees = CollectedPayments::recuesParLAgence(CollectedPayments::lateFeeIncome(self::leasePayments(false)->join('agencies', 'agencies.id', '=', 'leases.agency_id')), 'late_fee_received_by_landlord')
            ->whereColumn('lease_payments.currency', '!=', 'agencies.currency')
            ->where('lease_payments.late_fee_paid_at', '>=', $since)
            ->whereIn('agencies.id', $agencyIds)
            ->toBase()
            ->selectRaw('agencies.id AS agency_id, lease_payments.currency, '.CollectedPayments::LATE_FEE_NET_SQL.' AS v');

        $bookings = CollectedPayments::recuesParLAgence(CollectedPayments::bookingIncome(self::bookingPayments(false)->join('agencies', 'agencies.id', '=', 'properties.agency_id')))
            ->whereColumn('booking_payments.currency', '!=', 'agencies.currency')
            ->where('booking_payments.paid_at', '>=', $since)
            ->whereIn('agencies.id', $agencyIds)
            ->toBase()
            ->selectRaw('agencies.id AS agency_id, booking_payments.currency, '.CollectedPayments::BOOKING_NET_SQL.' AS v');

        return DB::query()
            ->fromSub($leases->unionAll($lateFees)->unionAll($bookings), 'income')
            ->selectRaw('agency_id, currency, SUM(v) AS total')
            ->groupBy('agency_id', 'currency')
            ->get()
            ->groupBy('agency_id')
            ->map(fn ($rows): array => self::others($rows->pluck('total', 'currency')->all(), '', $key))
            ->all();
    }

    /** Le revenu des 30 derniers jours d'UNE agence, par la même sous-requête. Chaîne décimale (principe 3). */
    public static function last30DaysOf(int $agencyId): string
    {
        $valeur = DB::table('agencies')
            ->where('agencies.id', $agencyId)
            ->selectSub(self::since(now()->subDays(30)), 'revenue')
            ->value('revenue');

        return self::decimal($valeur);
    }

    /**
     * P268.06 — `other_currencies` en chaînes décimales, depuis des montants par devise ; à étaler, vide sans autre devise.
     *
     * @param  array<string, mixed>  $amounts  devise → montant
     * @return array{}|array{other_currencies: list<array<string, string>>}
     */
    public static function others(array $amounts, string $currency, string $key): array
    {
        $others = AmountsByCurrency::others(array_map(fn ($amount): array => [$key => (float) $amount], $amounts), $currency, [$key]);

        return $others === [] ? [] : ['other_currencies' => array_map(
            fn (array $other): array => [...$other, $key => self::decimal($other[$key])],
            $others['other_currencies'],
        )];
    }

    public static function decimal(mixed $valeur): string
    {
        return number_format((float) ($valeur ?? 0), 2, '.', '');
    }

    private static function leasePayments(bool $ofRow = true): Builder
    {
        return LeasePayment::query()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->when($ofRow, fn (Builder $q) => $q->whereColumn('leases.agency_id', 'agencies.id'))
            ->whereNull('leases.deleted_at');
    }

    private static function bookingPayments(bool $ofRow = true): Builder
    {
        return BookingPayment::query()
            ->join('bookings', 'bookings.id', '=', 'booking_payments.booking_id')
            ->join('properties', 'properties.id', '=', 'bookings.property_id')
            ->when($ofRow, fn (Builder $q) => $q->whereColumn('properties.agency_id', 'agencies.id'))
            ->whereNull('bookings.deleted_at')
            ->whereNull('properties.deleted_at');
    }
}
