<?php

namespace App\Services\Dashboard;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\CommissionEntry;
use App\Models\Customer;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Services\Payments\AmountsByCurrency;
use App\Services\Payout\PayoutCalculator;
use Carbon\CarbonInterface;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

/**
 * Aggregates headline KPIs for the agency-level dashboard (TCK-032).
 *
 * TCK-595 — occupation, encaissé, impayés et cautions sortent de {@see PortfolioMetrics}, le calcul
 * du bailleur, appliqué au périmètre de l'agence : un même jeu de données rend les mêmes chiffres
 * dans les deux tableaux de bord (AC5). Le nombre de requêtes ne dépend ni du nombre de mois, ni du
 * nombre de biens (AC6).
 */
class DashboardAgencyService
{
    public function __construct(private readonly PortfolioMetrics $metrics) {}

    /**
     * TCK-2791 — les chiffres « du mois » (encaissé, reversé, commission, courte durée) suivent `$periode` ;
     * TCK-2865 — sous `last_12_months`, ils valent pour les douze mois (somme ; courte durée : une seule mesure) ;
     * les autres sont l'état du jour, listés dans `period.as_of_today` ({@see self::ETATS_DU_JOUR}).
     */
    public const ETATS_DU_JOUR = [
        'properties.total', 'properties.published', 'properties.rented', 'properties.available',
        'leases.active', 'customers_count', 'members_count', 'bookings.pending', 'maintenance.open',
        'finance.deposits_held', 'finance.overdue_count', 'finance.overdue_amount',
        'finance.late_fees_outstanding_count', 'finance.late_fees_outstanding_amount', 'finance.unpaid_rate_percent',
        'occupancy.rate_percent', 'occupancy.eligible_count', 'occupancy.occupied_count',
    ];

    /** P268.06 — les montants de `finance`, rendus aussi dans `finance.other_currencies`. */
    private const MONTANTS = [
        'revenue_month', 'lease_income_month', 'booking_income_month', 'net_paid_out_month', 'deposits_held',
        'commission_month', 'overdue_amount', 'late_fees_outstanding_amount',
    ];

    public function summary(Agency $agency, ?PeriodeDuTableauDeBord $periode = null): array
    {
        $periode ??= PeriodeDuTableauDeBord::moisEnCours();
        $monthStart = $periode->debut;
        $monthEnd = $periode->fin;
        $scope = PortfolioScope::agency((int) $agency->id);
        $currency = PayoutCalculator::agencyCurrency($agency)->value;
        $propertyIds = Property::query()->select('id')->where('agency_id', $agency->id);

        // TCK-1115 — « publiés » = au catalogue public, par le prédicat du catalogue lui-même
        // (`Property::public()`), et non « publié une fois » : un bien vendu, loué, en revue ou
        // refusé n'y est plus. En sous-requête de l'agrégat : aucune requête de plus (budget de
        // `DashboardQueryBudgetTest`).
        $public = Property::query()->public()->select('properties.id')->toBase();

        $properties = Property::query()
            ->where('agency_id', $agency->id)
            ->toBase()
            ->selectRaw('COUNT(*) AS total')
            ->selectRaw(
                'COUNT(*) FILTER (WHERE id IN ('.$public->toSql().')) AS published',
                $public->getBindings(),
            )
            ->selectRaw('COUNT(*) FILTER (WHERE status = ?) AS rented', [PropertyStatus::Rented->value])
            ->selectRaw('COUNT(*) FILTER (WHERE status = ?) AS available', [PropertyStatus::Available->value])
            ->first();

        $leases = Lease::query()
            ->where('agency_id', $agency->id)
            // P162.02 (TCK-1714) — le bail en préavis reste en cours, son loyer est dû.
            ->whereIn('status', Lease::ONGOING_STATUSES)
            ->toBase()
            ->selectRaw('COUNT(*) AS active')
            ->first();

        $customersCount = Customer::where('agency_id', $agency->id)->count();

        $pendingBookings = Booking::query()
            ->whereIn('property_id', $propertyIds)
            ->where('status', BookingStatus::Pending->value)
            ->count();

        $openMaintenance = MaintenanceRequest::query()
            ->whereIn('property_id', $propertyIds)
            ->open()
            ->count();

        $leaseIncome = $this->metrics->leaseIncomeByMonth($scope, $monthStart, $monthEnd);
        $bookingIncome = $this->metrics->bookingIncomeByMonth($scope, $monthStart, $monthEnd);
        $netPaidOut = $this->metrics->netPaidOutByMonth($scope, $monthStart, $monthEnd);
        // TCK-2865 — une seule mesure sur la période (nuitées ÷ capacité), jamais une moyenne de taux.
        $shortStay = $this->metrics->shortStayOccupancyOver($scope, $monthStart, $monthEnd);
        $occupancyToday = $this->metrics->longStayOccupancyToday($scope);
        $overdue = $this->metrics->overdue($scope);

        // P268.06 — chaque montant dans sa devise : celle de l'agence garde les clés, les autres suivent.
        // TCK-2865 — la somme des mois servis : un mois, ou douze sous `last_12_months`.
        $amounts = AmountsByCurrency::byKey([
            'lease_income_month' => array_map($periode->somme(...), $leaseIncome),
            'booking_income_month' => array_map($periode->somme(...), $bookingIncome),
            'net_paid_out_month' => array_map($periode->somme(...), $netPaidOut),
            'deposits_held' => $this->metrics->depositsHeldByCurrency($scope),
            'commission_month' => self::commissionByCurrency((int) $agency->id, $monthStart, $monthEnd),
        ], $overdue['amounts']);
        foreach ($amounts as $code => $row) {
            $amounts[$code]['revenue_month'] = ($row['lease_income_month'] ?? 0.0) + ($row['booking_income_month'] ?? 0.0);
        }
        $own = fn (string $key): float => AmountsByCurrency::of($amounts, $currency, $key);

        return [
            'agency_id' => $agency->id,
            'period' => $periode->enTete(self::ETATS_DU_JOUR),
            'properties' => [
                'total' => (int) $properties->total,
                'published' => (int) $properties->published,
                'rented' => (int) $properties->rented,
                'available' => (int) $properties->available,
            ],
            'leases' => [
                'active' => (int) $leases->active,
            ],
            'customers_count' => $customersCount,
            'members_count' => self::membersCount((int) $agency->id),
            'bookings' => [
                'pending' => $pendingBookings,
            ],
            'maintenance' => [
                'open' => $openMaintenance,
            ],
            'finance' => [
                'currency' => $currency,
                'revenue_month' => $own('revenue_month'),
                'lease_income_month' => $own('lease_income_month'),
                'booking_income_month' => $own('booking_income_month'),
                'net_paid_out_month' => $own('net_paid_out_month'),
                'deposits_held' => $own('deposits_held'),
                'commission_month' => $own('commission_month'),
                'overdue_count' => $overdue['count'],
                'overdue_amount' => $own('overdue_amount'),
                // P206.03 (ADR-0057, amendement du 2026-10-24) — à part de l'impayé, qui ne les compte pas.
                'late_fees_outstanding_count' => $overdue['late_fees_count'],
                'late_fees_outstanding_amount' => $own('late_fees_outstanding_amount'),
                // P93.03 (TCK-1177) — impayé ÷ facturé des échéances échues sur 12 mois, `null` sans échéance.
                'unpaid_rate_percent' => $this->metrics->unpaidRate($scope, $currency),
                ...AmountsByCurrency::others($amounts, $currency, self::MONTANTS),
            ],
            // TCK-2626 — le taux du jour rendu avec sa base ; les clés d'avant gardent nom et sens.
            'occupancy' => [
                'rate_percent' => $occupancyToday['rate_percent'],
                'eligible_count' => $occupancyToday['eligible_count'],
                'occupied_count' => $occupancyToday['occupied_count'],
                'short_stay_percent' => $shortStay,
            ],
        ];
    }

    /**
     * Monthly time-series: revenue (encaissé) and long-stay occupancy, one grouped query each.
     *
     * P268.06 — `revenue` et `overdue` sont dans la devise de l'agence (`currency`) ; chaque autre suit dans
     * `other_currencies`, absent sans autre devise.
     *
     * @return array{months: array<int,string>, currency: string, other_currencies?: list<array<string, mixed>>, overdue: array<int,float>, revenue: array<int,float>, occupancy: array<int,float|null>, short_stay_occupancy: array<int,float|null>}
     */
    public function monthlyTimeseries(Agency $agency, int $months = 12): array
    {
        $months = max(1, min($months, 36));
        $from = now()->subMonthsNoOverflow($months - 1)->startOfMonth();
        $to = now()->endOfMonth();
        $scope = PortfolioScope::agency((int) $agency->id);

        $leaseIncome = $this->metrics->leaseIncomeByMonth($scope, $from, $to);
        $bookingIncome = $this->metrics->bookingIncomeByMonth($scope, $from, $to);
        $occupancy = $this->metrics->longStayOccupancy($scope, $from, $to);
        $shortStay = $this->metrics->shortStayOccupancy($scope, $from, $to);
        $overdue = $this->metrics->overdueByMonth($scope, $from, $to);

        $labels = $this->metrics->months($from, $to);
        $currency = PayoutCalculator::agencyCurrency($agency)->value;
        $series = AmountsByCurrency::series([
            'revenue' => AmountsByCurrency::sum($leaseIncome, $bookingIncome),
            // TCK-2865 — l'impayé en fin de mois (le mois en cours : à aujourd'hui), {@see PortfolioMetrics::overdueByMonth()}.
            'overdue' => $overdue,
        ], $labels, $currency);

        return [
            'months' => $labels,
            ...$series,
            'occupancy' => array_map(static fn (string $m): ?float => $occupancy[$m] ?? null, $labels),
            'short_stay_occupancy' => array_map(static fn (string $m): ?float => $shortStay[$m] ?? null, $labels),
        ];
    }

    /**
     * TCK-595 (5 bis) — l'ÉQUIPE : utilisateurs distincts portant un profil agent ou admin d'agence
     * ACTIF dans l'agence. L'ancien compte additionnait agents et bailleurs, de tout statut, et omettait
     * les admins, sous une tuile « Équipe » qui mène à `/app/agency/team`.
     */
    public static function membersCount(int $agencyId): int
    {
        $staff = AgentProfile::query()->active()->where('agency_id', $agencyId)->select('user_id')
            ->union(AgencyAdminProfile::query()->active()->where('agency_id', $agencyId)->select('user_id'));

        return DB::query()->fromSub($staff, 'staff')->count();
    }

    /**
     * TCK-595 (ADR-0049 §5, verif-595 B1) — la commission de l'agence sur une période, par devise du bail (P268.06) : la base de
     * chaque bail ACTIVÉ dans la période (`signed_at` dans la période, hors `draft` et `pending_signature`).
     * Un bail résilié depuis reste compté : sa commission était acquise à l'activation.
     *
     * La base se lit dans le GRAND LIVRE dès que le bail y a une ligne (`base_amount`, figée à
     * l'activation) : une écriture de `leases.commission_amount` après coup ne fait pas diverger la
     * tuile. Un bail sans ligne (aucune part servie : le négociateur à 0 %, aucun collaborateur) n'en a
     * pas d'autre trace que `leases.commission_amount`, que l'API ne réécrit plus hors `draft` (B1) ;
     * le lire au grand livre seul lui ferait compter 0 pour une commission que l'agence garde entière.
     *
     * @return array<string, float> devise → commission
     */
    public static function commissionByCurrency(int $agencyId, CarbonInterface $from, CarbonInterface $to): array
    {
        return DB::query()
            ->fromSub(self::commissionBasesBetween($agencyId, $from, $to), 'bases')
            ->selectRaw('currency, SUM(base) AS total')
            ->groupBy('currency')
            ->pluck('total', 'currency')
            ->map(fn ($total): float => (float) $total)
            ->all();
    }

    /**
     * Une ligne par bail activé dans la période : `signed_at`, sa devise et sa base. Les lignes d'un même bail
     * portent la même `base_amount` (copiée à l'activation, quel que soit leur statut) : `MAX` la lit une
     * fois, quel que soit le nombre de parts.
     */
    public static function commissionBasesBetween(int $agencyId, CarbonInterface $from, CarbonInterface $to): QueryBuilder
    {
        $frozen = CommissionEntry::query()
            ->where('agency_id', $agencyId)
            ->toBase()
            ->selectRaw('lease_id, MAX(base_amount) AS base')
            ->groupBy('lease_id');

        return Lease::query()
            ->where('leases.agency_id', $agencyId)
            ->whereBetween('leases.signed_at', [$from, $to])
            ->whereNotIn('leases.status', [LeaseStatus::Draft->value, LeaseStatus::PendingSignature->value])
            ->toBase()
            ->leftJoinSub($frozen, 'frozen', 'frozen.lease_id', '=', 'leases.id')
            ->selectRaw('leases.signed_at, leases.currency, COALESCE(frozen.base, leases.commission_amount, 0) AS base');
    }
}
