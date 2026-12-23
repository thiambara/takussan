<?php

namespace App\Services\Dashboard;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\Review;
use App\Models\User;
use App\Services\Maintenance\MaintenanceStateMachine;
use App\Services\Payments\AmountsByCurrency;
use App\Services\Payments\PaymentHistory;
use App\Services\Payout\PayoutCalculator;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * Owner-facing dashboard — portfolio KPIs scoped to the landlord's user id.
 *
 * TCK-595 — les chiffres sortent de {@see PortfolioMetrics}, le calcul partagé avec l'agence :
 * occupation par jours-biens et nuitées, encaissé hors dépôts et restitutions, réservations
 * comprises, net reversé au seul bailleur. Le nombre de requêtes ne dépend ni du nombre de mois, ni
 * du nombre de biens ou de baux (AC6).
 */
class DashboardOwnerService
{
    /** TCK-2623 — le mois des loyers se lit à l'heure de Dakar. */
    public const TIMEZONE = 'Africa/Dakar';

    public function __construct(private readonly PortfolioMetrics $metrics) {}

    /**
     * TCK-2791 — l'encaissé, le reversé, les loyers du mois (`rent_month`) et la courte durée suivent la période ;
     * le reste est l'état du jour, listé dans `period.as_of_today` — `expected_monthly` compris : c'est le loyer
     * des baux en cours AUJOURD'HUI.
     */
    public const ETATS_DU_JOUR = [
        'portfolio.total', 'portfolio.rented', 'portfolio.available', 'leases.active', 'bookings.pending',
        'finance.deposits_held', 'finance.expected_monthly', 'finance.overdue_count', 'finance.overdue_amount',
        'occupancy.rate_percent', 'occupancy.eligible_count', 'occupancy.occupied_count',
        'maintenance.quotes_pending', 'visits.to_confirm', 'reviews.unanswered',
    ];

    /** P268.06 — les montants de `finance`, puis de `finance.rent_month`, rendus aussi dans leur `other_currencies`. */
    private const MONTANTS = [
        'cashflow_month', 'lease_income_month', 'booking_income_month', 'net_paid_out_month', 'deposits_held',
        'expected_monthly', 'overdue_amount',
    ];

    private const MONTANTS_DES_LOYERS = ['received_amount', 'overdue_amount', 'upcoming_amount', 'refunded_amount'];

    public function summary(User $owner, ?PeriodeDuTableauDeBord $periode = null): array
    {
        $periode ??= PeriodeDuTableauDeBord::moisEnCours();
        $monthStart = $periode->debut;
        $monthEnd = $periode->fin;
        $scope = PortfolioScope::landlord((int) $owner->id);
        // TCK-2275 (P232.01, P232.06) — les biens et les baux dont il est le bailleur au sens de
        // `BailleurDuBien`, comme `PortfolioScope::landlord` : ni ceux qu'il a saisis comme agent,
        // ni, bailleur d'une agence B, ceux d'une agence A où il n'est que personnel.
        $propertyIds = $scope->properties(Property::query()->select('id'));

        $portfolio = $scope->properties(Property::query())
            ->toBase()
            // P127.04 (TCK-1359) — un bien archivé ou vendu a quitté le portefeuille.
            ->selectRaw('COUNT(*) FILTER (WHERE status NOT IN (?, ?)) AS total', array_map(
                static fn (PropertyStatus $s): string => $s->value,
                Property::OUT_OF_PORTFOLIO_STATUSES,
            ))
            ->selectRaw('COUNT(*) FILTER (WHERE status = ?) AS rented', [PropertyStatus::Rented->value])
            ->selectRaw('COUNT(*) FILTER (WHERE status = ?) AS available', [PropertyStatus::Available->value])
            // P268.06 — la devise de son agence active, lue dans cette requête (budget de l'accueil).
            ->selectSub(Agency::query()->select('currency')->whereKey($owner->agency_id)->toBase(), 'currency')
            ->first();

        // TCK-2623 — les baux en cours et les loyers du mois sortent d'UNE requête : le budget de requêtes de
        // l'accueil du bailleur (`DashboardQueryBudgetTest`) ne bouge pas. P268.06 — une ligne par devise.
        $loyers = $this->bauxEtLoyersDuMois($scope, $periode);
        $compte = fn (string $colonne): int => (int) $loyers->sum($colonne);

        $pendingBookings = Booking::query()
            ->whereIn('property_id', $propertyIds)
            ->where('status', BookingStatus::Pending->value)
            ->count();

        $leaseIncome = $this->metrics->leaseIncomeByMonth($scope, $monthStart, $monthEnd);
        $bookingIncome = $this->metrics->bookingIncomeByMonth($scope, $monthStart, $monthEnd);
        $netPaidOut = $this->metrics->netPaidOutByMonth($scope, $monthStart, $monthEnd);
        // TCK-2865 — une seule mesure sur la période (nuitées ÷ capacité), jamais une moyenne de taux.
        $shortStay = $this->metrics->shortStayOccupancyOver($scope, $monthStart, $monthEnd);
        $occupancyToday = $this->metrics->longStayOccupancyToday($scope);
        $overdue = $this->metrics->overdue($scope);

        $currency = (Currency::tryFrom((string) $portfolio->currency) ?? Currency::default())->value;

        // P268.06 — chaque montant dans sa devise : celle de son agence garde les clés, les autres suivent.
        // TCK-2865 — la somme des mois servis : un mois, ou douze sous `last_12_months`.
        $amounts = AmountsByCurrency::byKey([
            'lease_income_month' => array_map($periode->somme(...), $leaseIncome),
            'booking_income_month' => array_map($periode->somme(...), $bookingIncome),
            'net_paid_out_month' => array_map($periode->somme(...), $netPaidOut),
            'deposits_held' => $this->metrics->depositsHeldByCurrency($scope),
        ], AmountsByCurrency::sum(
            array_map(fn (array $row): array => ['overdue_amount' => $row['overdue_amount']], $overdue['amounts']),
            AmountsByCurrency::fromRows($loyers, ['expected_monthly' => 'expected_monthly']),
        ));
        foreach ($amounts as $code => $row) {
            $amounts[$code]['cashflow_month'] = ($row['lease_income_month'] ?? 0.0) + ($row['booking_income_month'] ?? 0.0);
        }
        $own = fn (string $key): float => AmountsByCurrency::of($amounts, $currency, $key);
        $rentAmounts = AmountsByCurrency::fromRows($loyers, array_combine(self::MONTANTS_DES_LOYERS, self::MONTANTS_DES_LOYERS));
        $ownRent = fn (string $key): float => AmountsByCurrency::of($rentAmounts, $currency, $key);

        return [
            'owner_id' => $owner->id,
            'period' => $periode->enTete(self::ETATS_DU_JOUR),
            'portfolio' => [
                'total' => (int) $portfolio->total,
                'rented' => (int) $portfolio->rented,
                'available' => (int) $portfolio->available,
            ],
            'leases' => [
                'active' => $compte('active'),
            ],
            'bookings' => [
                'pending' => $pendingBookings,
            ],
            'finance' => [
                'currency' => $currency,
                'cashflow_month' => $own('cashflow_month'),
                'lease_income_month' => $own('lease_income_month'),
                'booking_income_month' => $own('booking_income_month'),
                'net_paid_out_month' => $own('net_paid_out_month'),
                'deposits_held' => $own('deposits_held'),
                'expected_monthly' => $own('expected_monthly'),
                'overdue_count' => $overdue['count'],
                'overdue_amount' => $own('overdue_amount'),
                ...AmountsByCurrency::others($amounts, $currency, self::MONTANTS),
                'rent_month' => [
                    'currency' => $currency,
                    'received_count' => $compte('received_count'),
                    'expected_count' => $compte('expected_count'),
                    'received_amount' => $ownRent('received_amount'),
                    // TCK-2774 — les non soldées du même mois, en retard ou à venir (`bauxEtLoyersDuMois`).
                    'overdue_count' => $compte('overdue_count'),
                    'overdue_amount' => $ownRent('overdue_amount'),
                    'upcoming_count' => $compte('upcoming_count'),
                    'upcoming_amount' => $ownRent('upcoming_amount'),
                    // TCK-2820 — les remboursées échues du même mois : reçues puis rendues, pas en retard.
                    'refunded_count' => $compte('refunded_count'),
                    'refunded_amount' => $ownRent('refunded_amount'),
                    ...AmountsByCurrency::others($rentAmounts, $currency, self::MONTANTS_DES_LOYERS),
                ],
            ],
            // TCK-2626 — le taux du jour rendu avec sa base ; les clés d'avant gardent nom et sens.
            'occupancy' => [
                'rate_percent' => $occupancyToday['rate_percent'],
                'eligible_count' => $occupancyToday['eligible_count'],
                'occupied_count' => $occupancyToday['occupied_count'],
                'short_stay_percent' => $shortStay,
            ],
            'maintenance' => [
                'quotes_pending' => MaintenanceRequest::query()
                    ->whereIn('property_id', $propertyIds)
                    ->whereIn('status', MaintenanceStateMachine::AWAITING_QUOTE_DECISION)
                    ->count(),
            ],
            'visits' => [
                // TCK-590 n'a pas créé de statut « demandée » : une visite à confirmer est une visite
                // `scheduled` encore à venir (repli prescrit par le ticket).
                'to_confirm' => PropertyVisit::query()
                    ->whereIn('property_id', $propertyIds)
                    ->where('status', VisitStatus::Scheduled->value)
                    ->where('scheduled_at', '>=', now())
                    ->count(),
            ],
            'reviews' => [
                'unanswered' => Review::query()
                    ->where('reviewable_type', Property::class)
                    ->whereIn('reviewable_id', $propertyIds)
                    ->where('is_approved', true)
                    ->whereNull('reply_content')
                    ->count(),
            ],
        ];
    }

    /**
     * TCK-2623 — « Loyers de novembre : 8 reçus sur 14 ». Les échéances de LOYER (`rent`) des baux du
     * bailleur, quel que soit leur statut de bail, dont `due_date` tombe dans le mois servi (TCK-2791) à l'heure
     * de Dakar :
     *  - `expected_count` : toutes, hors annulées (une échéance remplacée par un renouvellement n'est
     *    plus due). Une échéance en échec de paiement (`failed`) reste attendue : elle repasse à payée ;
     *  - `received_count` / `received_amount` : les soldées (`paid`), montant net de ce qui a été rendu ;
     *  - TCK-2774 — `overdue_count` / `overdue_amount` : les non soldées (`status != paid`, `failed`
     *    compris) échues AVANT aujourd'hui à Dakar ; `upcoming_count` / `upcoming_amount` : les
     *    non soldées dues aujourd'hui ou après, `refunded` compris. Montant = le reste dû, l'accesseur
     *    `remaining_amount` ({@see PaymentHistory::remainingAmountSql()}) ;
     *  - TCK-2820 — `refunded_count` / `refunded_amount` : les `refunded` échues AVANT aujourd'hui, sorties
     *    du retard (reçues puis rendues, personne à relancer). Montant = `refund_amount`, le montant rendu.
     *    Invariant : reçus + en retard + à venir + remboursés = attendus.
     *    Borné au mois servi : ce n'est pas l'impayé du bailleur (`overdue_*`, toutes périodes). Le jour est
     *    celui d'aujourd'hui quelle que soit la période : sur `last_month`, tout non soldé est en retard.
     *
     * Ni caution, ni restitution de caution (règle de « Ma situation »), ni charges ou régularisation :
     * ce sont des échéances, pas des loyers.
     *
     * P268.06 — une ligne par devise pour les baux, une par devise pour les loyers : les comptes s'additionnent
     * (toutes devises), les montants se lisent par devise.
     *
     * @return Collection<int, object>
     */
    private function bauxEtLoyersDuMois(PortfolioScope $scope, PeriodeDuTableauDeBord $periode): Collection
    {
        // TCK-2791 — le mois servi, au calendrier de Dakar. TCK-2865 — la période servie : du premier jour de son
        // premier mois au dernier jour de son dernier (douze mois sous `last_12_months`).
        $debut = $periode->debut->setTimezone(self::TIMEZONE)->startOfMonth();
        $fin = $periode->fin->setTimezone(self::TIMEZONE)->endOfMonth();
        $paye = PaymentStatus::Paid->value;
        // TCK-2774 — « aujourd'hui » au calendrier de Dakar, comme le mois.
        $aujourdhui = CarbonImmutable::now(self::TIMEZONE)->toDateString();
        $resteDu = PaymentHistory::remainingAmountSql('lease_payments');
        $rembourse = PaymentStatus::Refunded->value;
        $enRetard = 'lease_payments.status NOT IN (?, ?) AND lease_payments.due_date < ?::date';
        $aVenir = 'lease_payments.status != ? AND lease_payments.due_date >= ?::date';
        $rembourseEchu = 'lease_payments.status = ? AND lease_payments.due_date < ?::date';

        // TCK-2865 — la règle des loyers attendus, partagée avec `timeseries.expected`.
        $loyers = CollectedPayments::rentExpected()
            ->whereBetween('lease_payments.due_date', [$debut->toDateString(), $fin->toDateString()])
            ->whereIn('lease_payments.lease_id', $scope->leases(Lease::query()->select('leases.id')))
            ->toBase()
            ->selectRaw('lease_payments.currency, 0 AS active, 0 AS expected_monthly, COUNT(*) AS expected_count')
            ->selectRaw('COUNT(*) FILTER (WHERE lease_payments.status = ?) AS received_count', [$paye])
            ->selectRaw('COALESCE(SUM('.CollectedPayments::LEASE_NET_SQL.') FILTER (WHERE lease_payments.status = ?), 0) AS received_amount', [$paye])
            ->selectRaw("COUNT(*) FILTER (WHERE {$enRetard}) AS overdue_count", [$paye, $rembourse, $aujourdhui])
            ->selectRaw("COALESCE(SUM({$resteDu}) FILTER (WHERE {$enRetard}), 0) AS overdue_amount", [$paye, $rembourse, $aujourdhui])
            ->selectRaw("COUNT(*) FILTER (WHERE {$aVenir}) AS upcoming_count", [$paye, $aujourdhui])
            ->selectRaw("COALESCE(SUM({$resteDu}) FILTER (WHERE {$aVenir}), 0) AS upcoming_amount", [$paye, $aujourdhui])
            ->selectRaw("COUNT(*) FILTER (WHERE {$rembourseEchu}) AS refunded_count", [$rembourse, $aujourdhui])
            ->selectRaw("COALESCE(SUM(COALESCE(lease_payments.refund_amount, 0)) FILTER (WHERE {$rembourseEchu}), 0) AS refunded_amount", [$rembourse, $aujourdhui])
            ->groupBy('lease_payments.currency');

        return $scope->leases(Lease::query())
            // P162.02 (TCK-1714) — le bail en préavis reste en cours, son loyer est dû.
            ->whereIn('status', Lease::ONGOING_STATUSES)
            ->toBase()
            ->selectRaw('currency, COUNT(*) AS active, COALESCE(SUM(monthly_rent), 0) AS expected_monthly, '
                .'0 AS expected_count, 0 AS received_count, 0 AS received_amount, 0 AS overdue_count, 0 AS overdue_amount, '
                .'0 AS upcoming_count, 0 AS upcoming_amount, 0 AS refunded_count, 0 AS refunded_amount')
            ->groupBy('currency')
            ->unionAll($loyers)
            ->get();
    }

    /**
     * P268.06 — les montants sont dans la devise de l'agence active (`currency`) ; chaque autre suit dans
     * `other_currencies`, absent sans autre devise. `$currency` évite de relire ce que `summary()` a rendu.
     */
    public function monthlyTimeseries(User $owner, int $months = 12, ?string $currency = null): array
    {
        $currency ??= PayoutCalculator::agencyCurrency(Agency::query()->find($owner->agency_id) ?? new Agency)->value;
        $months = max(1, min($months, 36));
        $from = now()->subMonthsNoOverflow($months - 1)->startOfMonth();
        $to = now()->endOfMonth();
        $scope = PortfolioScope::landlord((int) $owner->id);

        $leaseIncome = $this->metrics->leaseIncomeByMonth($scope, $from, $to);
        $bookingIncome = $this->metrics->bookingIncomeByMonth($scope, $from, $to);
        $occupancy = $this->metrics->longStayOccupancy($scope, $from, $to);
        $shortStay = $this->metrics->shortStayOccupancy($scope, $from, $to);
        $netPaidOut = $this->metrics->netPaidOutByMonth($scope, $from, $to);
        $expected = $this->metrics->expectedRentByMonth($scope, $from, $to);

        $labels = $this->metrics->months($from, $to);

        return [
            'months' => $labels,
            ...AmountsByCurrency::series([
                'cashflow' => AmountsByCurrency::sum($leaseIncome, $bookingIncome),
                'net_paid_out' => $netPaidOut,
                // TCK-2865 — les loyers attendus du mois (échéances de loyer échéant dans le mois), face à `cashflow`.
                'expected' => $expected,
            ], $labels, $currency),
            'occupancy' => array_map(static fn (string $m): ?float => $occupancy[$m] ?? null, $labels),
            'short_stay_occupancy' => array_map(static fn (string $m): ?float => $shortStay[$m] ?? null, $labels),
        ];
    }
}
