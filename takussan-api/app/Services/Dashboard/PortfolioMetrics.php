<?php

namespace App\Services\Dashboard;

use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PayeeRole;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\RentPeriod;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Services\Payout\FacturesDuBailleur;
use App\Services\Payout\PayoutClawbacks;
use App\Services\Payout\PiecesGardees;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-595 — les chiffres d'un portefeuille (bailleur ou agence), sur les règles de calcul du ticket.
 *
 * **Un chiffre ne se reconstruit pas depuis un statut courant.** L'occupation d'un mois passé se lit
 * dans les DATES des baux et des réservations : un bail `expired`, `terminated` ou `renewed` occupe
 * encore les mois où il courait. L'ancien calcul comptait les baux `active` d'aujourd'hui, et janvier
 * valait 0 pour un bail terminé en juin.
 *
 * Chaque méthode est UNE requête, quel que soit le nombre de mois, de biens ou de baux : la série
 * mensuelle coûtait 1 + 2 × mois requêtes (34 pour 12 mois), et aucun tableau de bord n'a de cache
 * (un tableau de bord en cache ment après un paiement).
 *
 * Règles :
 * - *Biens éligibles* : feuilles (sans enfant), `contract_type = rent`, hors brouillon, archivé, en
 *   revue, refusé, vendu, créés avant la fin du mois mesuré. Longue durée = `rent_period` mensuel ou
 *   annuel ; courte durée = journalier ou hebdomadaire.
 * - *Un mois passé* (avant le mois en cours) garde en plus, au dénominateur comme au numérateur, tout
 *   bien feuille de la périodicité qu'un bail (longue durée) ou une réservation (courte durée) y
 *   couvrait au moins un jour, quels que soient son statut et son `contract_type` d'aujourd'hui
 *   (P93.01, TCK-1173) : archiver ou vendre un bien ne réécrit pas l'occupation de janvier. Aucune
 *   date de passage en `archived` ou `sold` n'existe en base ; le mois en cours garde donc
 *   l'exclusion par statut courant, et un bien resté vacant tout un mois passé puis archivé en sort.
 * - *Occupation longue durée* = jours-biens couverts par un bail hors `draft` et `pending_signature`
 *   ÷ (biens éligibles × jours du mois). Fin effective = la plus tôt de `end_date` et `terminated_at`,
 *   incluse. Un jour d'un bien ne compte qu'une fois, même sous deux baux. *Aujourd'hui*, seuls les
 *   baux `active | terminating` occupent (TCK-2626) : {@see self::longStayOccupancyToday()}.
 * - *Occupation courte durée* = nuitées des réservations `confirmed | completed` (`end_date` exclue)
 *   ÷ (biens éligibles × jours du mois). `null` sans bien éligible.
 * - *Encaissé*, *Impayé* : {@see CollectedPayments}.
 * - *Net reversé* = Σ `payouts.net_amount` `completed`, par `processed_at`, `payee_role = landlord`
 *   (TCK-594) : une caution rendue au locataire n'est jamais un versement au bailleur.
 * - *Cautions détenues* = Σ `deposit` payés − Σ `deposit_refund` payés.
 */
class PortfolioMetrics
{
    private const EXCLUDED_PROPERTY_STATUSES = [
        PropertyStatus::Draft,
        PropertyStatus::Archived,
        PropertyStatus::PendingReview,
        PropertyStatus::Rejected,
        PropertyStatus::Sold,
    ];

    private const NON_OCCUPYING_LEASE_STATUSES = [LeaseStatus::Draft, LeaseStatus::PendingSignature];

    private const OCCUPYING_BOOKING_STATUSES = [BookingStatus::Confirmed, BookingStatus::Completed];

    /**
     * Occupation longue durée, mois par mois, de `$from` à `$to` inclus (mois calendaires).
     *
     * @return array<string, float|null> `Y-m` => pourcentage à 2 décimales, ou `null` sans bien
     *                                   éligible ce mois-là : rien à occuper n'est pas tout vacant
     *                                   (TCK-1114, P127.02)
     */
    public function longStayOccupancy(PortfolioScope $scope, CarbonInterface $from, CarbonInterface $to): array
    {
        [$start, $end] = $this->monthBounds($from, $to);
        [$eligibleSql, $eligibleBindings] = $this->eligibleSql($scope, [RentPeriod::Monthly, RentPeriod::Yearly]);

        $sql = <<<SQL
            WITH eligible AS ({$eligibleSql}),
            months AS (
                SELECT generate_series(?::date, ?::date, interval '1 month')::date AS m
            ),
            covered_days AS (
                SELECT DISTINCT l.property_id, d::date AS d
                FROM leases l
                JOIN eligible e ON e.id = l.property_id
                CROSS JOIN LATERAL generate_series(
                    GREATEST(l.start_date, ?::date),
                    LEAST(l.end_date, l.terminated_at::date, ?::date),
                    interval '1 day'
                ) AS d
                WHERE l.deleted_at IS NULL
                  AND l.status NOT IN (?, ?)
                  AND e.created_at < (date_trunc('month', d) + interval '1 month')
                  AND (e.is_current OR d < ?::date)
            ),
            denom AS (
                SELECT months.m, COUNT(e.id) AS n
                FROM months
                LEFT JOIN eligible e ON e.created_at < (months.m + interval '1 month')
                  AND (e.is_current OR (months.m < ?::date AND EXISTS (
                      SELECT 1 FROM covered_days cd
                      WHERE cd.property_id = e.id AND date_trunc('month', cd.d) = months.m
                  )))
                GROUP BY months.m
            ),
            covered AS (
                SELECT date_trunc('month', d)::date AS m, COUNT(*) AS days
                FROM covered_days
                GROUP BY 1
            )
            SELECT denom.m, denom.n, COALESCE(covered.days, 0) AS days
            FROM denom
            LEFT JOIN covered ON covered.m = denom.m
            ORDER BY denom.m
            SQL;

        $rows = DB::select($sql, array_merge(
            $eligibleBindings,
            [$start->toDateString(), $end->startOfMonth()->toDateString()],
            [$start->toDateString(), $end->toDateString()],
            array_map(static fn (LeaseStatus $s): string => $s->value, self::NON_OCCUPYING_LEASE_STATUSES),
            [$this->currentMonthStart(), $this->currentMonthStart()],
        ));

        $out = [];
        foreach ($rows as $row) {
            $month = CarbonImmutable::parse($row->m);
            $capacity = (int) $row->n * $month->daysInMonth;
            $out[$month->format('Y-m')] = $capacity > 0 ? round(((int) $row->days / $capacity) * 100, 2) : null;
        }

        return $out;
    }

    /**
     * Occupation courte durée, mois par mois : nuitées réservées ÷ (biens éligibles × jours du mois).
     *
     * @return array<string, float|null> `Y-m` => pourcentage, ou `null` sans bien courte durée
     */
    public function shortStayOccupancy(PortfolioScope $scope, CarbonInterface $from, CarbonInterface $to): array
    {
        $out = [];
        foreach ($this->shortStayRows($scope, $from, $to) as $mois => [$capacity, $nights]) {
            $out[$mois] = $capacity > 0 ? round(($nights / $capacity) * 100, 2) : null;
        }

        return $out;
    }

    /**
     * TCK-2865 — l'occupation courte durée d'une PÉRIODE de plusieurs mois, en une mesure : nuitées réservées de
     * la période ÷ capacité de la période (Σ biens éligibles × jours, mois par mois). Jamais la moyenne des taux
     * mensuels : un mois à un seul bien éligible pèserait autant qu'un mois à vingt. `null` sans aucune capacité
     * sur la période. Même requête que {@see self::shortStayOccupancy()}.
     */
    public function shortStayOccupancyOver(PortfolioScope $scope, CarbonInterface $from, CarbonInterface $to): ?float
    {
        $capacity = 0;
        $nights = 0;
        foreach ($this->shortStayRows($scope, $from, $to) as [$c, $n]) {
            $capacity += $c;
            $nights += $n;
        }

        return $capacity > 0 ? round(($nights / $capacity) * 100, 2) : null;
    }

    /**
     * La capacité (biens éligibles × jours du mois) et les nuitées réservées, mois par mois : UNE requête.
     *
     * @return array<string, array{0: int, 1: int}>
     */
    private function shortStayRows(PortfolioScope $scope, CarbonInterface $from, CarbonInterface $to): array
    {
        [$start, $end] = $this->monthBounds($from, $to);
        [$eligibleSql, $eligibleBindings] = $this->eligibleSql($scope, [RentPeriod::Daily, RentPeriod::Weekly]);

        $sql = <<<SQL
            WITH eligible AS ({$eligibleSql}),
            months AS (
                SELECT generate_series(?::date, ?::date, interval '1 month')::date AS m
            ),
            nights AS (
                SELECT DISTINCT b.property_id, d::date AS d
                FROM bookings b
                JOIN eligible e ON e.id = b.property_id
                CROSS JOIN LATERAL generate_series(
                    GREATEST(b.start_date, ?::date),
                    LEAST(b.end_date - 1, ?::date),
                    interval '1 day'
                ) AS d
                WHERE b.deleted_at IS NULL
                  AND b.kind = ?
                  AND b.status IN (?, ?)
                  AND e.created_at < (date_trunc('month', d) + interval '1 month')
                  AND (e.is_current OR d < ?::date)
            ),
            denom AS (
                SELECT months.m, COUNT(e.id) AS n
                FROM months
                LEFT JOIN eligible e ON e.created_at < (months.m + interval '1 month')
                  AND (e.is_current OR (months.m < ?::date AND EXISTS (
                      SELECT 1 FROM nights nd
                      WHERE nd.property_id = e.id AND date_trunc('month', nd.d) = months.m
                  )))
                GROUP BY months.m
            ),
            covered AS (
                SELECT date_trunc('month', d)::date AS m, COUNT(*) AS nights
                FROM nights
                GROUP BY 1
            )
            SELECT denom.m, denom.n, COALESCE(covered.nights, 0) AS nights
            FROM denom
            LEFT JOIN covered ON covered.m = denom.m
            ORDER BY denom.m
            SQL;

        $rows = DB::select($sql, array_merge(
            $eligibleBindings,
            [$start->toDateString(), $end->startOfMonth()->toDateString()],
            [$start->toDateString(), $end->toDateString()],
            // TCK-2735 (ADR-0102 § 3) — seul un séjour occupe des nuits.
            [BookingKind::Stay->value],
            array_map(static fn (BookingStatus $s): string => $s->value, self::OCCUPYING_BOOKING_STATUSES),
            [$this->currentMonthStart(), $this->currentMonthStart()],
        ));

        $out = [];
        foreach ($rows as $row) {
            $month = CarbonImmutable::parse($row->m);
            $out[$month->format('Y-m')] = [(int) $row->n * $month->daysInMonth, (int) $row->nights];
        }

        return $out;
    }

    /**
     * Occupation longue durée AUJOURD'HUI : biens éligibles couverts par un bail ce jour-là, rendue
     * AVEC sa base (TCK-2626) — « 100 % » se lit « 2 sur 2 », pas à côté de « 54 disponibles » qui
     * comptent la vente et la courte durée.
     *
     * Le taux est `null` sans bien éligible, comme l'occupation courte durée : « rien à occuper »
     * n'est pas « tout est vacant » (TCK-1114).
     *
     * TCK-2626 — aujourd'hui, seul un bail EN COURS occupe (`Lease::ONGOING_STATUSES` : `active`,
     * `terminating`), la règle de « Baux actifs » : un bail `terminated` sans `terminated_at`, ou
     * `expired` avant son `end_date`, n'occupe plus son bien. La série mensuelle passée garde
     * `NON_OCCUPYING_LEASE_STATUSES` : un bail fini a bien occupé les jours d'avant sa fin (TCK-1173).
     *
     * @return array{rate_percent: float|null, eligible_count: int, occupied_count: int}
     */
    public function longStayOccupancyToday(PortfolioScope $scope): array
    {
        [$eligibleSql, $eligibleBindings] = $this->eligibleSql($scope, [RentPeriod::Monthly, RentPeriod::Yearly]);
        $today = now()->toDateString();
        $ongoing = implode(', ', array_fill(0, count(Lease::ONGOING_STATUSES), '?'));

        $sql = <<<SQL
            WITH eligible AS ({$eligibleSql})
            SELECT
                COUNT(*) AS n,
                COUNT(*) FILTER (WHERE EXISTS (
                    SELECT 1 FROM leases l
                    WHERE l.property_id = e.id
                      AND l.deleted_at IS NULL
                      AND l.status IN ({$ongoing})
                      AND l.start_date <= ?::date
                      AND COALESCE(LEAST(l.end_date, l.terminated_at::date), ?::date) >= ?::date
                )) AS occupied
            FROM eligible e
            WHERE e.is_current
              AND e.created_at <= ?
            SQL;

        $row = DB::selectOne($sql, array_merge(
            $eligibleBindings,
            Lease::ONGOING_STATUSES,
            [$today, $today, $today, now()],
        ));

        $n = (int) ($row->n ?? 0);
        $occupied = (int) ($row->occupied ?? 0);

        return [
            'rate_percent' => $n > 0 ? round(($occupied / $n) * 100, 2) : null,
            'eligible_count' => $n,
            'occupied_count' => $occupied,
        ];
    }

    /**
     * Loyers encaissés par mois (`paid_at`), types revenu seulement, montant − remboursement.
     *
     * @return array<string, array<string, float>> devise → `Y-m` → montant (P268.06)
     */
    public function leaseIncomeByMonth(PortfolioScope $scope, CarbonInterface $from, CarbonInterface $to): array
    {
        [$start, $end] = $this->monthBounds($from, $to);

        $ofScope = fn (Builder $q): Builder => $q
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where(fn (Builder $q) => $scope->leases($q));

        // P351.01 (ADR-0159, point 2) — l'agence ne compte pas ce que le bailleur a reçu ; lui, si.
        $deLAgence = fn (Builder $q, string $colonne = 'received_by_landlord'): Builder => $scope->deBailleur() ? $q : CollectedPayments::recuesParLAgence($q, $colonne);

        $rents = $deLAgence($ofScope(CollectedPayments::leaseIncome()))
            ->whereBetween('lease_payments.paid_at', [$start->startOfDay(), $end->endOfDay()])
            ->selectRaw("to_char(date_trunc('month', lease_payments.paid_at), 'YYYY-MM') AS m, lease_payments.currency, ".CollectedPayments::LEASE_NET_SQL.' AS v')
            ->toBase();

        // P206.02 (ADR-0057, amendement du 2026-10-24) — la pénalité réglée, au mois de son règlement,
        // dans la même requête : le budget de requêtes de l'accueil ne bouge pas.
        $lateFees = $deLAgence($ofScope(CollectedPayments::lateFeeIncome()), 'late_fee_received_by_landlord')
            ->whereBetween('lease_payments.late_fee_paid_at', [$start->startOfDay(), $end->endOfDay()])
            ->selectRaw("to_char(date_trunc('month', lease_payments.late_fee_paid_at), 'YYYY-MM') AS m, lease_payments.currency, ".CollectedPayments::LATE_FEE_NET_SQL.' AS v')
            ->toBase();

        $rows = DB::query()
            ->fromSub($rents->unionAll($lateFees), 'income')
            ->selectRaw('m, currency, SUM(v) AS total')
            ->groupBy('m', 'currency')
            ->get();

        return $this->fillByCurrency($start, $end, $rows);
    }

    /**
     * Réservations encaissées par mois (`paid_at`), montant − remboursement.
     *
     * @return array<string, array<string, float>> devise → `Y-m` → montant (P268.06)
     */
    public function bookingIncomeByMonth(PortfolioScope $scope, CarbonInterface $from, CarbonInterface $to): array
    {
        [$start, $end] = $this->monthBounds($from, $to);

        $rows = CollectedPayments::bookingIncome()
            ->join('bookings', 'bookings.id', '=', 'booking_payments.booking_id')
            ->join('properties', 'properties.id', '=', 'bookings.property_id')
            ->whereNull('bookings.deleted_at')
            ->where(fn (Builder $q) => $scope->properties($q))
            ->unless($scope->deBailleur(), fn (Builder $q) => CollectedPayments::recuesParLAgence($q))
            ->whereBetween('booking_payments.paid_at', [$start->startOfDay(), $end->endOfDay()])
            ->selectRaw("to_char(date_trunc('month', booking_payments.paid_at), 'YYYY-MM') AS m, booking_payments.currency, SUM(".CollectedPayments::BOOKING_NET_SQL.') AS total')
            ->groupBy('m', 'booking_payments.currency')
            ->toBase()
            ->get();

        return $this->fillByCurrency($start, $end, $rows);
    }

    /**
     * Net reversé au bailleur par mois (`processed_at`).
     *
     * @return array<string, array<string, float>> devise → `Y-m` → montant (P268.06)
     */
    public function netPaidOutByMonth(PortfolioScope $scope, CarbonInterface $from, CarbonInterface $to): array
    {
        [$start, $end] = $this->monthBounds($from, $to);
        // TCK-3982 — le versé d'un bailleur ne compte pas les pièces d'un bien gardé par l'agence, comme son relevé.
        $partGardee = $scope->deBailleur() ? ' - ('.PiecesGardees::partSql().')' : '';

        $rows = Payout::query()
            ->where('payouts.'.$scope->payoutColumn, $scope->id)
            ->where('payouts.status', PayoutStatus::Completed->value)
            ->where('payouts.payee_role', PayeeRole::Landlord->value)
            ->whereBetween('payouts.processed_at', [$start->startOfDay(), $end->endOfDay()])
            ->selectRaw("to_char(date_trunc('month', payouts.processed_at), 'YYYY-MM') AS m, payouts.currency, SUM(payouts.net_amount + COALESCE(payouts.clawback_amount, 0){$partGardee}) AS total")
            ->groupBy('m', 'payouts.currency')
            ->toBase()
            ->get();

        // TCK-2151 (P205.03 ; ADR-0039, amendement du 2026-10-24, point 4) — la reprise est un versé
        // négatif daté de son mois ; le reversement qui l'impute compte avant reprise (ci-dessus).
        $clawbacks = DB::table(PayoutClawbacks::TABLE)
            ->where($scope->payoutColumn, $scope->id)
            ->when($scope->deBailleur(), fn (QueryBuilder $q) => PiecesGardees::horsReprisesGardees($q))
            ->whereBetween('refunded_at', [$start->startOfDay(), $end->endOfDay()])
            ->selectRaw("to_char(date_trunc('month', refunded_at), 'YYYY-MM') AS m, currency, -SUM(amount) AS total")
            ->groupBy('m', 'currency')
            ->get();

        return $this->fillByCurrency($start, $end, $rows->concat($clawbacks));
    }

    /**
     * TCK-3192 (P258.03) — cautions détenues, par devise : dépôts payés − restitutions payées − retenues réglées, sur tous les
     * baux du périmètre.
     *
     * @return array<string, float>
     */
    public function depositsHeldByCurrency(PortfolioScope $scope): array
    {
        // ADR-0152 (TCK-3756) — la caution déclarée versée avant Takussan est détenue sans échéance. Réunie aux mouvements dans la
        // même requête : `DashboardQueryBudgetTest` compte.
        $reprises = Lease::query()
            ->where(fn (Builder $q) => $scope->leases($q))
            ->cautionReprise()
            ->toBase()
            ->selectRaw('leases.currency, leases.deposit_amount AS held');

        $mouvements = LeasePayment::query()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where(fn (Builder $q) => $scope->leases($q))
            ->heldDepositMovements()
            // P351.02 (ADR-0159, point 4) — la caution que le bailleur a reçue est détenue par lui.
            ->unless($scope->deBailleur(), fn (Builder $q) => CollectedPayments::recuesParLAgence($q))
            ->toBase()
            ->selectRaw('lease_payments.currency, CASE WHEN lease_payments.payment_type = ? THEN -lease_payments.amount ELSE lease_payments.amount END AS held', [LeasePaymentType::DepositRefund->value])
            ->unionAll($reprises)
            // P355.04 — la part retenue, sa facture réglée, revient au bailleur : elle n'est plus détenue.
            ->unionAll(FacturesDuBailleur::reglees(FacturesDuBailleur::RETENUE)
                ->whereNull('leases.deleted_at')
                ->where(fn (Builder $q) => $scope->leases($q))
                ->toBase()
                ->select('invoices.currency')
                ->selectRaw('-invoices.total_amount AS held'));

        return DB::query()->fromSub($mouvements, 'cautions')
            ->selectRaw('currency, SUM(held) AS held')
            ->groupBy('currency')
            ->pluck('held', 'currency')
            ->map(fn ($held): float => (float) $held)
            ->all();
    }

    /**
     * Impayés à date : échéances `pending | partially_paid | late` échues, hors restitution de caution,
     * comptées au reste dû. P268.06 — les comptes couvrent toutes les devises, les montants se lisent par devise.
     *
     * @return array{count: int, late_fees_count: int, amounts: array<string, array{overdue_amount: float, late_fees_outstanding_amount: float}>}
     */
    public function overdue(PortfolioScope $scope): array
    {
        $ofScope = fn (Builder $q): Builder => $q
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where(fn (Builder $q) => $scope->leases($q));

        $owed = $ofScope(CollectedPayments::leaseOwed())
            ->whereDate('lease_payments.due_date', '<', now()->toDateString())
            ->selectRaw("'owed' AS k, lease_payments.currency, COUNT(*) AS n, COALESCE(SUM(".CollectedPayments::OWED_REMAINING_SQL.'), 0) AS total')
            ->groupBy('lease_payments.currency')
            ->toBase();

        // P206.03 (ADR-0057, amendement du 2026-10-24, point 3) — les pénalités à recouvrer, total à
        // part, lues dans la même requête : le budget de requêtes de l'accueil ne bouge pas.
        $lateFees = $ofScope(CollectedPayments::lateFeesOutstanding())
            ->selectRaw("'late_fees' AS k, lease_payments.currency, COUNT(*) AS n, COALESCE(SUM(".CollectedPayments::LATE_FEE_OUTSTANDING_SQL.'), 0) AS total')
            ->groupBy('lease_payments.currency')
            ->toBase();

        $rows = $owed->unionAll($lateFees)->get();

        $amounts = [];
        foreach ($rows as $row) {
            $amounts[$row->currency] ??= ['overdue_amount' => 0.0, 'late_fees_outstanding_amount' => 0.0];
            $amounts[$row->currency][$row->k === 'owed' ? 'overdue_amount' : 'late_fees_outstanding_amount'] = (float) $row->total;
        }

        return [
            'count' => (int) $rows->where('k', 'owed')->sum('n'),
            'late_fees_count' => (int) $rows->where('k', 'late_fees')->sum('n'),
            'amounts' => $amounts,
        ];
    }

    /**
     * TCK-2865 — l'*Impayé* EN FIN DE MOIS, mois par mois (`timeseries.overdue` de l'agence), au reste dû, sur la
     * règle de {@see CollectedPayments::leaseOwed()} (jamais une restitution de caution) appliquée à la date de
     * fin du mois, pas au statut d'aujourd'hui — un chiffre passé ne se reconstruit pas depuis un statut courant :
     *
     *  - une échéance compte pour le mois M si elle était ÉCHUE à la fin de M (`due_date` avant le 1er du mois
     *    suivant ; pour le mois en cours, avant aujourd'hui, comme {@see self::overdue()}) ;
     *  - et NON SOLDÉE à cette date : encore due aujourd'hui (`pending | partially_paid | late`, comptée au reste
     *    dû), ou soldée APRÈS la fin de M (`paid | refunded` dont `paid_at` est postérieur, comptée au montant :
     *    elle était due en entier). Un loyer soldé dans son mois ne compte jamais.
     *
     * Le point du mois en cours vaut donc l'`overdue_amount` de {@see self::overdue()}. Limite connue : un versement partiel n'est pas
     * daté (`metadata.paid_amount`) ; une échéance encore partiellement payée est comptée à son reste dû
     * d'aujourd'hui dans tous les mois où elle était échue. Une requête, quel que soit le nombre de mois.
     *
     * @return array<string, array<string, float>> devise → `Y-m` → montant (P268.06)
     */
    public function overdueByMonth(PortfolioScope $scope, CarbonInterface $from, CarbonInterface $to): array
    {
        [$start, $end] = $this->monthBounds($from, $to);
        $owed = CollectedPayments::owedStatusValues();
        $owedPlaceholders = implode(', ', array_fill(0, count($owed), '?'));
        $soldees = [PaymentStatus::Paid->value, PaymentStatus::Refunded->value];

        $payments = LeasePayment::query()
            ->exceptDepositRefunds()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where(fn (Builder $q) => $scope->leases($q))
            ->where(fn (Builder $q) => $q
                ->whereIn('lease_payments.status', $owed)
                ->orWhere(fn (Builder $q) => $q
                    ->whereIn('lease_payments.status', $soldees)
                    ->where('lease_payments.paid_at', '>=', $start->addMonthNoOverflow()->startOfDay())))
            ->whereDate('lease_payments.due_date', '<=', $end->toDateString())
            ->toBase()
            ->selectRaw('lease_payments.due_date, lease_payments.paid_at, lease_payments.currency')
            ->selectRaw("lease_payments.status IN ({$owedPlaceholders}) AS still_owed", $owed)
            ->selectRaw(
                "CASE WHEN lease_payments.status IN ({$owedPlaceholders}) THEN ".CollectedPayments::OWED_REMAINING_SQL.' ELSE lease_payments.amount END AS owed',
                $owed,
            );

        $sql = <<<SQL
            SELECT to_char(mois.m, 'YYYY-MM') AS m, p.currency, COALESCE(SUM(p.owed), 0) AS total
            FROM generate_series(?::date, ?::date, interval '1 month') AS mois(m)
            JOIN ({$payments->toSql()}) p
              ON p.due_date < LEAST((mois.m + interval '1 month')::date, ?::date)
             AND (p.still_owed OR p.paid_at >= LEAST(mois.m + interval '1 month', ?::timestamp))
            GROUP BY mois.m, p.currency
            SQL;

        $rows = DB::select($sql, array_merge(
            [$start->toDateString(), $end->startOfMonth()->toDateString()],
            $payments->getBindings(),
            [now()->toDateString(), now()->toDateTimeString()],
        ));

        return $this->fillByCurrency($start, $end, $rows);
    }

    /**
     * TCK-2865 — les loyers ATTENDUS par mois (`timeseries.expected` du bailleur) : la somme des échéances de loyer
     * dont `due_date` tombe dans le mois, au montant facial, sur la règle de « Loyers du mois »
     * ({@see CollectedPayments::rentExpected()}, que `DashboardOwnerService::loyersDuMois()` lit aussi).
     *
     * @return array<string, array<string, float>> devise → `Y-m` → montant (P268.06)
     */
    public function expectedRentByMonth(PortfolioScope $scope, CarbonInterface $from, CarbonInterface $to): array
    {
        [$start, $end] = $this->monthBounds($from, $to);

        $rows = CollectedPayments::rentExpected()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where(fn (Builder $q) => $scope->leases($q))
            ->whereBetween('lease_payments.due_date', [$start->toDateString(), $end->toDateString()])
            ->selectRaw("to_char(date_trunc('month', lease_payments.due_date), 'YYYY-MM') AS m, lease_payments.currency, SUM(lease_payments.amount) AS total")
            ->groupBy('m', 'lease_payments.currency')
            ->toBase()
            ->get();

        return $this->fillByCurrency($start, $end, $rows);
    }

    /**
     * Taux d'impayés (P93.03, TCK-1177) : l'impayé des échéances échues sur les 12 derniers mois ÷ le
     * facturé des mêmes échéances, en points (0..100). Même assiette des deux côtés — échéances hors
     * restitution de caution, dues dans `[aujourd'hui − 12 mois, aujourd'hui[`, de baux non supprimés,
     * quel que soit leur statut de bail ; le facturé écarte les lignes `cancelled` et `failed`, qui ne
     * sont pas dues. `null` sans échéance échue : « rien de facturé » n'est pas « 0 % d'impayés ».
     *
     * L'ancien taux rapportait l'impayé CUMULÉ au loyer MENSUEL des seuls baux `active` : 350 % pour
     * trois loyers en retard, 0 % quand l'impayé venait d'un bail clos.
     *
     * P268.06 — un taux se calcule par devise : celui de `$currency` (la devise de l'agence).
     */
    public function unpaidRate(PortfolioScope $scope, string $currency): ?float
    {
        $today = now()->toDateString();
        $owed = CollectedPayments::owedStatusValues();
        $owedPlaceholders = implode(', ', array_fill(0, count($owed), '?'));

        $row = LeasePayment::query()
            ->exceptDepositRefunds()
            ->where('lease_payments.currency', $currency)
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where(fn (Builder $q) => $scope->leases($q))
            ->whereNotIn('lease_payments.status', [PaymentStatus::Cancelled->value, PaymentStatus::Failed->value])
            ->whereDate('lease_payments.due_date', '>=', now()->subMonthsNoOverflow(12)->toDateString())
            ->whereDate('lease_payments.due_date', '<', $today)
            ->toBase()
            ->selectRaw('COALESCE(SUM(lease_payments.amount), 0) AS billed')
            ->selectRaw(
                "COALESCE(SUM(CASE WHEN lease_payments.status IN ({$owedPlaceholders}) THEN ".CollectedPayments::OWED_REMAINING_SQL.' ELSE 0 END), 0) AS owed',
                $owed,
            )
            ->first();

        $billed = (float) ($row->billed ?? 0);

        return $billed > 0 ? round(((float) $row->owed / $billed) * 100, 2) : null;
    }

    /**
     * La requête des biens du périmètre pour un ensemble de périodicités : feuilles de la périodicité,
     * et `is_current` vrai pour les biens « éligibles » aujourd'hui (location, statut hors exclusions).
     * Un bien qui ne l'est pas ne compte que pour les mois passés qu'un bail ou une réservation couvre.
     *
     * @param  list<RentPeriod>  $periods
     * @return array{0: string, 1: list<mixed>}
     */
    private function eligibleSql(PortfolioScope $scope, array $periods): array
    {
        $statusPlaceholders = implode(', ', array_fill(0, count(self::EXCLUDED_PROPERTY_STATUSES), '?'));
        $periodPlaceholders = implode(', ', array_fill(0, count($periods), '?'));
        [$scopeSql, $scopeBindings] = $scope->propertiesSql('p');

        $sql = <<<SQL
            SELECT p.id, p.created_at,
                (p.contract_type = ? AND p.status NOT IN ({$statusPlaceholders})) AS is_current
            FROM properties p
            WHERE p.deleted_at IS NULL
              AND {$scopeSql}
              AND p.rent_period IN ({$periodPlaceholders})
              AND NOT EXISTS (
                  SELECT 1 FROM properties c WHERE c.parent_id = p.id AND c.deleted_at IS NULL
              )
            SQL;

        return [$sql, array_merge(
            [ContractType::Rent->value],
            array_map(static fn (PropertyStatus $s): string => $s->value, self::EXCLUDED_PROPERTY_STATUSES),
            $scopeBindings,
            array_map(static fn (RentPeriod $p): string => $p->value, $periods),
        )];
    }

    /** Premier jour du mois en cours : les mois d'avant ne lisent plus le statut d'aujourd'hui. */
    private function currentMonthStart(): string
    {
        return now()->startOfMonth()->toDateString();
    }

    /** @return array{0: CarbonImmutable, 1: CarbonImmutable} premier jour du premier mois, dernier jour du dernier */
    private function monthBounds(CarbonInterface $from, CarbonInterface $to): array
    {
        return [
            CarbonImmutable::parse($from->toDateString())->startOfMonth(),
            CarbonImmutable::parse($to->toDateString())->endOfMonth()->startOfDay(),
        ];
    }

    /**
     * Les mois civils (`Y-m`) de la fenêtre, ceux de toutes les séries.
     *
     * @return list<string>
     */
    public function months(CarbonInterface $from, CarbonInterface $to): array
    {
        [$start, $end] = $this->monthBounds($from, $to);

        $out = [];
        for ($cursor = $start; $cursor->lessThanOrEqualTo($end); $cursor = $cursor->addMonthNoOverflow()) {
            $out[] = $cursor->format('Y-m');
        }

        return $out;
    }

    /**
     * P268.06 — une série par devise lue, chaque mois présent (0 sans mouvement). Une devise sans aucun
     * mouvement n'y est pas.
     *
     * @param  iterable<object{m: string, currency: string, total: mixed}>  $rows
     * @return array<string, array<string, float>>
     */
    private function fillByCurrency(CarbonImmutable $start, CarbonImmutable $end, iterable $rows): array
    {
        $empty = array_fill_keys($this->months($start, $end), 0.0);

        $out = [];
        foreach ($rows as $row) {
            $out[$row->currency] ??= $empty;
            $out[$row->currency][$row->m] = round($out[$row->currency][$row->m] + (float) $row->total, 2);
        }

        return $out;
    }
}
