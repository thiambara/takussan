<?php

namespace App\Services\Dashboard;

use App\Models\BookingPayment;
use App\Models\LeasePayment;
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
 * jointures écartent baux, réservations et biens supprimés.
 */
final class AgencyRevenue
{
    /**
     * La sous-requête scalaire du revenu encaissé depuis `$since`, corrélée sur `agencies.id` de la requête
     * englobante. Rend un `numeric` (jamais `NULL`).
     */
    public static function since(DateTimeInterface $since): QueryBuilder
    {
        $leases = CollectedPayments::leaseIncome(self::leasePayments())
            ->where('lease_payments.paid_at', '>=', $since)
            ->toBase()
            ->selectRaw('COALESCE(SUM('.CollectedPayments::LEASE_NET_SQL.'), 0)');

        $lateFees = CollectedPayments::lateFeeIncome(self::leasePayments())
            ->where('lease_payments.late_fee_paid_at', '>=', $since)
            ->toBase()
            ->selectRaw('COALESCE(SUM('.CollectedPayments::LATE_FEE_NET_SQL.'), 0)');

        $bookings = CollectedPayments::bookingIncome(self::bookingPayments())
            ->where('booking_payments.paid_at', '>=', $since)
            ->toBase()
            ->selectRaw('COALESCE(SUM('.CollectedPayments::BOOKING_NET_SQL.'), 0)');

        return DB::query()->selectRaw(
            "({$leases->toSql()}) + ({$lateFees->toSql()}) + ({$bookings->toSql()})",
            [...$leases->getBindings(), ...$lateFees->getBindings(), ...$bookings->getBindings()],
        );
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

    public static function decimal(mixed $valeur): string
    {
        return number_format((float) ($valeur ?? 0), 2, '.', '');
    }

    private static function leasePayments(): Builder
    {
        return LeasePayment::query()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereColumn('leases.agency_id', 'agencies.id')
            ->whereNull('leases.deleted_at');
    }

    private static function bookingPayments(): Builder
    {
        return BookingPayment::query()
            ->join('bookings', 'bookings.id', '=', 'booking_payments.booking_id')
            ->join('properties', 'properties.id', '=', 'bookings.property_id')
            ->whereColumn('properties.agency_id', 'agencies.id')
            ->whereNull('bookings.deleted_at')
            ->whereNull('properties.deleted_at');
    }
}
