<?php

namespace App\Services\Reporting;

use App\Models\Agency;
use App\Models\Enums\Currency;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PayoutStatus;
use App\Models\Invoice;
use App\Models\Payout;
use App\Services\Dashboard\CollectedPayments;
use App\Services\Dashboard\PortfolioMetrics;
use App\Services\Dashboard\PortfolioScope;
use App\Services\Payments\AmountsByCurrency;
use App\Services\Payments\LeasePaymentReminderReader;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * TCK-2657 (ADR-0100 § 4) — le point de l'argent d'une agence pour un mois civil : ce qui est
 * encaissé (et le mois d'avant), ce qui est en retard, les cautions détenues, les reversements qui
 * attendent et les factures en brouillon. Seulement des nombres et des codes : le front écrit le
 * texte (principe 5).
 *
 * Aucune règle n'est réécrite ici, elles sont lues :
 * - *Encaissé* = {@see CollectedPayments} (loyers d'un type de revenu, pénalités réglées datées par
 *   `late_fee_paid_at`, réservations), sur le périmètre de la tuile de l'accueil
 *   ({@see PortfolioScope::agency()}) : le mois courant rend `finance.revenue_month` de
 *   `GET /api/dashboard/agency`. Le compte est celui des PAIEMENTS (loyers et réservations) ; une
 *   pénalité réglée ajoute son montant sans compter un paiement de plus.
 * - *Impayé* = la règle de la balance âgée ({@see AgingBalanceService}) et de la tuile « Impayés »
 *   (échéance due, échue AVANT aujourd'hui, au reste dû), répartie en trois tranches de retard.
 *   C'est un état À DATE (`as_of`), quel que soit le mois demandé : le statut d'une échéance est
 *   celui d'aujourd'hui, l'impayé d'un mois passé ne se reconstitue pas.
 *
 * TCK-3192 (P258.03) — chaque montant est celui de la devise de l'agence ; les autres devises suivent dans
 * `other_currencies`, sans conversion ({@see AmountsByCurrency}). Les comptes portent sur toutes les devises.
 *
 * Le mois se lit à l'heure de Dakar ; ses bornes sont converties dans le fuseau de l'application
 * (celui des horodatages en base) avant d'atteindre la requête.
 */
class FinanceSummaryService
{
    public const TIMEZONE = 'Africa/Dakar';

    /** Tranches de retard, en jours (bornes incluses), dans l'ordre d'affichage. */
    public const AGE_BUCKETS = [
        'under_8' => [1, 7],
        'from_8_to_30' => [8, 30],
        'over_30' => [31, null],
    ];

    public function __construct(private readonly PortfolioMetrics $metrics) {}

    /** Le mois courant, à l'heure de Dakar, en `YYYY-MM`. */
    public static function currentPeriod(): string
    {
        return now(self::TIMEZONE)->format('Y-m');
    }

    /** @return array<string, mixed> */
    public function forAgency(Agency $agency, string $period): array
    {
        $scope = PortfolioScope::agency((int) $agency->id);
        $currency = $agency->currency?->value ?? Currency::default()->value;
        $monthStart = CarbonImmutable::createFromFormat('!Y-m', $period, self::TIMEZONE);
        $collected = $this->collected(
            $scope,
            $monthStart->subMonthNoOverflow(),
            $monthStart,
            $monthStart->addMonthNoOverflow(),
            $currency,
        );
        $deposits = array_map(fn (float $held): array => ['amount' => $held], $this->metrics->depositsHeldByCurrency($scope));

        return [
            'period' => $period,
            'as_of' => now(self::TIMEZONE)->toDateString(),
            'currency' => $currency,
            'collected' => $collected,
            'overdue' => $this->overdue($scope, $currency),
            'deposits_held' => AmountsByCurrency::of($deposits, $currency),
            'deposits_held_other_currencies' => AmountsByCurrency::others($deposits, $currency)['other_currencies'] ?? [],
            ...$this->payouts((int) $agency->id, $currency),
            'invoices_draft' => $this->draftInvoices((int) $agency->id, $currency),
        ];
    }

    /**
     * L'encaissé du mois `[$from, $to[` et celui du mois d'avant `[$previous, $from[`, en une requête.
     *
     * @return array<string, mixed> `amount`, `count`, `previous_amount`, et `other_currencies`
     */
    private function collected(PortfolioScope $scope, CarbonImmutable $previous, CarbonImmutable $from, CarbonImmutable $to, string $currency): array
    {
        $appTz = config('app.timezone');
        [$previous, $from, $to] = array_map(fn (CarbonImmutable $d) => $d->setTimezone($appTz), [$previous, $from, $to]);

        $ofLeases = fn (Builder $q): Builder => $q
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where(fn (Builder $q) => $scope->leases($q));
        $slice = fn (Builder $q, string $table, string $column, string $value, int $counts) => $q
            ->where($column, '>=', $previous)
            ->where($column, '<', $to)
            ->selectRaw("CASE WHEN {$column} >= ? THEN 'current' ELSE 'previous' END AS p, {$table}.currency AS currency, {$value} AS v, {$counts} AS n", [$from])
            ->toBase();

        // P351.01 (ADR-0159, point 2) — l'agence ne compte pas ce que le bailleur a reçu ; lui, si.
        $deLAgence = fn (Builder $q, string $colonne = 'received_by_landlord'): Builder => $scope->deBailleur() ? $q : CollectedPayments::recuesParLAgence($q, $colonne);
        $rents = $slice($deLAgence($ofLeases(CollectedPayments::leaseIncome())), 'lease_payments', 'lease_payments.paid_at', CollectedPayments::LEASE_NET_SQL, 1);
        $lateFees = $slice($deLAgence($ofLeases(CollectedPayments::lateFeeIncome()), 'late_fee_received_by_landlord'), 'lease_payments', 'lease_payments.late_fee_paid_at', CollectedPayments::LATE_FEE_NET_SQL, 0);
        $bookings = $slice(
            $deLAgence(CollectedPayments::bookingIncome())
                ->join('bookings', 'bookings.id', '=', 'booking_payments.booking_id')
                ->join('properties', 'properties.id', '=', 'bookings.property_id')
                ->whereNull('bookings.deleted_at')
                ->where(fn (Builder $q) => $scope->properties($q)),
            'booking_payments',
            'booking_payments.paid_at',
            CollectedPayments::BOOKING_NET_SQL,
            1,
        );

        $rows = DB::query()
            ->fromSub($rents->unionAll($lateFees)->unionAll($bookings), 'collected')
            ->selectRaw("currency, SUM(v) FILTER (WHERE p = 'current') AS current, SUM(v) FILTER (WHERE p = 'previous') AS previous, COALESCE(SUM(n) FILTER (WHERE p = 'current'), 0) AS n")
            ->groupBy('currency')
            ->get();
        $byCurrency = AmountsByCurrency::fromRows($rows, ['amount' => 'current', 'previous_amount' => 'previous']);

        return [
            'amount' => AmountsByCurrency::of($byCurrency, $currency),
            'count' => (int) $rows->sum('n'),
            'previous_amount' => AmountsByCurrency::of($byCurrency, $currency, 'previous_amount'),
            ...AmountsByCurrency::others($byCurrency, $currency, ['amount', 'previous_amount']),
        ];
    }

    /**
     * @return array<string, mixed> `amount`, `count`, `leases_count`, `never_reminded_count`, `by_age`
     */
    private function overdue(PortfolioScope $scope, string $currency): array
    {
        [$neverReminded, $neverRemindedBindings] = LeasePaymentReminderReader::neverRemindedSql();
        $today = now(self::TIMEZONE)->toDateString();
        $query = CollectedPayments::leaseOwed()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where(fn (Builder $q) => $scope->leases($q))
            ->whereDate('lease_payments.due_date', '<', $today)
            ->toBase()
            ->groupByRaw(self::currencyThenAll('lease_payments.currency'))
            ->selectRaw('lease_payments.currency, GROUPING(lease_payments.currency) AS every_currency')
            ->selectRaw('COUNT(*) AS n, COALESCE(SUM('.CollectedPayments::OWED_REMAINING_SQL.'), 0) AS total')
            ->selectRaw('COUNT(DISTINCT lease_payments.lease_id) AS leases')
            // TCK-2658 (ADR-0105 § 3) — en retard sans aucune relance, notée ou automatique.
            ->selectRaw('COUNT(*) FILTER (WHERE '.$neverReminded.') AS never_reminded', $neverRemindedBindings);

        foreach (self::AGE_BUCKETS as $key => [$min, $max]) {
            $condition = $max === null
                ? "(?::date - lease_payments.due_date) >= {$min}"
                : "(?::date - lease_payments.due_date) BETWEEN {$min} AND {$max}";
            $query->selectRaw("COUNT(*) FILTER (WHERE {$condition}) AS {$key}_n", [$today]);
            $query->selectRaw('COALESCE(SUM('.CollectedPayments::OWED_REMAINING_SQL.") FILTER (WHERE {$condition}), 0) AS {$key}_total", [$today]);
        }

        [$all, $rows] = self::allThenByCurrency($query->get());
        $cell = fn (string $count, string $total): array => [
            'count' => (int) $all->{$count},
            ...self::amount($rows, $total, $currency),
        ];
        $byAge = [];
        foreach (array_keys(self::AGE_BUCKETS) as $key) {
            $byAge[$key] = $cell("{$key}_n", "{$key}_total");
        }

        return [
            ...$cell('n', 'total'),
            'leases_count' => (int) $all->leases,
            'never_reminded_count' => (int) $all->never_reminded,
            'by_age' => $byAge,
        ];
    }

    /**
     * Les reversements de l'agence qui attendent une approbation (ADR-0039 § 4), et ceux qui
     * attendent d'être versés (`pending`, la tuile d'aujourd'hui), au net ; et leur union
     * (`payouts_open`, TCK-2720), avec les bailleurs distincts qui attendent.
     *
     * @return array<string, array<string, mixed>>
     */
    private function payouts(int $agencyId, string $currency): array
    {
        $awaiting = PayoutStatus::AwaitingApproval->value;
        $pending = PayoutStatus::Pending->value;

        $found = Payout::query()
            ->where('agency_id', $agencyId)
            ->whereIn('status', [$awaiting, $pending])
            ->toBase()
            ->groupByRaw(self::currencyThenAll('currency'))
            ->selectRaw('currency, GROUPING(currency) AS every_currency')
            ->selectRaw('COUNT(*) FILTER (WHERE status = ?) AS awaiting_n', [$awaiting])
            ->selectRaw('COALESCE(SUM(net_amount) FILTER (WHERE status = ?), 0) AS awaiting_total', [$awaiting])
            // Vérification adverse de TCK-2657 — la file d'approbation compte tous les bénéficiaires,
            // mais `landlords_count` ne compte que les BAILLEURS : un reversement à un prestataire porte
            // `landlord_id = provider_id`, une caution rendue le bailleur du bail (PayeeRole).
            ->selectRaw('COUNT(DISTINCT landlord_id) FILTER (WHERE status = ? AND payee_role = ?) AS awaiting_landlords', [$awaiting, PayeeRole::Landlord->value])
            ->selectRaw('COUNT(*) FILTER (WHERE status = ?) AS pending_n', [$pending])
            ->selectRaw('COALESCE(SUM(net_amount) FILTER (WHERE status = ?), 0) AS pending_total', [$pending])
            // TCK-2720 — les deux files ensemble (la requête ne lit qu'elles) : un bailleur qui attend
            // un reversement à approuver ET un autre à verser n'est compté qu'une fois.
            ->selectRaw('COUNT(*) AS open_n')
            ->selectRaw('COALESCE(SUM(net_amount), 0) AS open_total')
            ->selectRaw('COUNT(DISTINCT landlord_id) FILTER (WHERE payee_role = ?) AS open_landlords', [PayeeRole::Landlord->value])
            ->get();
        [$all, $rows] = self::allThenByCurrency($found);

        return [
            'payouts_awaiting_approval' => [
                'count' => (int) $all->awaiting_n,
                ...self::amount($rows, 'awaiting_total', $currency),
                'landlords_count' => (int) $all->awaiting_landlords,
            ],
            'payouts_pending' => [
                'count' => (int) $all->pending_n,
                ...self::amount($rows, 'pending_total', $currency),
            ],
            'payouts_open' => [
                'count' => (int) $all->open_n,
                ...self::amount($rows, 'open_total', $currency),
                'landlords_count' => (int) $all->open_landlords,
            ],
        ];
    }

    /** @return array<string, mixed> */
    private function draftInvoices(int $agencyId, string $currency): array
    {
        [$all, $rows] = self::allThenByCurrency(Invoice::query()
            ->where('agency_id', $agencyId)
            ->where('status', InvoiceStatus::Draft->value)
            ->toBase()
            ->groupByRaw(self::currencyThenAll('currency'))
            ->selectRaw('currency, GROUPING(currency) AS every_currency')
            ->selectRaw('COUNT(*) AS n, COALESCE(SUM(total_amount), 0) AS total')
            ->get());

        return ['count' => (int) $all->n, ...self::amount($rows, 'total', $currency)];
    }

    /**
     * TCK-3192 (P258.03) — une ligne par devise, et UNE pour toutes : un montant se lit par devise, un
     * compte de baux ou de bailleurs distincts ne se somme pas d'une devise à l'autre.
     */
    private static function currencyThenAll(string $column): string
    {
        return "GROUPING SETS (({$column}), ())";
    }

    /**
     * @param  Collection<int, \stdClass>  $found
     * @return array{0: \stdClass, 1: Collection<int, \stdClass>} la ligne de toutes les devises, puis celles de chacune
     */
    private static function allThenByCurrency(Collection $found): array
    {
        [$all, $rows] = $found->partition(fn (\stdClass $row): bool => (int) $row->every_currency === 1);

        return [$all->firstOrFail(), $rows];
    }

    /**
     * @param  Collection<int, \stdClass>  $rows
     * @return array<string, mixed> `amount`, et `other_currencies` s'il y en a
     */
    private static function amount(Collection $rows, string $column, string $currency): array
    {
        $byCurrency = AmountsByCurrency::fromRows($rows, ['amount' => $column]);

        return ['amount' => AmountsByCurrency::of($byCurrency, $currency), ...AmountsByCurrency::others($byCurrency, $currency)];
    }
}
