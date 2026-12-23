<?php

namespace App\Services\Reporting;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\Currency;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\UserStatus;
use App\Models\Lease;
use App\Models\PlatformMetricDaily;
use App\Models\Property;
use App\Models\User;
use App\Services\Billing\PlatformPayoutService;
use App\Services\Dashboard\CollectedPayments;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;

/**
 * TCK-595 (ADR-0057) — les métriques de la console plateforme : mesure courante et instantané du jour.
 *
 * Flux (rattrapables, datés par `paid_at`) : GMV = l'*Encaissé* de la fenêtre
 * ({@see CollectedPayments}), frais = Σ montant × `platform_fee_pct_at_payment` / 100. Stocks (jamais
 * rattrapés) : comptes par statut courant et revenu d'abonnement
 * ({@see PlatformReportingService::subscriptionRevenueAt()}).
 *
 * `GET /api/admin/system/metrics` et l'instantané lisent ces mêmes méthodes : une tuile et sa
 * tendance ne peuvent pas suivre deux règles.
 */
class PlatformMetricsSnapshotter
{
    /** Fenêtre glissante du GMV, des frais et du take rate. */
    public const WINDOW_DAYS = 30;

    public function __construct(private readonly PlatformReportingService $reporting) {}

    /**
     * Encaissé et frais plateforme sur `[from, to]`, en deux requêtes (loyers, réservations).
     *
     * @return array{gmv: float, fees: float}
     */
    public function flowsBetween(?CarbonInterface $from, CarbonInterface $to): array
    {
        $leaseNet = CollectedPayments::LEASE_NET_SQL;
        $lease = CollectedPayments::leaseIncome()
            ->when($from !== null, fn ($q) => $q->where('lease_payments.paid_at', '>=', $from))
            ->where('lease_payments.paid_at', '<=', $to)
            ->toBase()
            ->selectRaw("COALESCE(SUM({$leaseNet}), 0) AS gmv, "
                ."COALESCE(SUM(({$leaseNet}) * COALESCE(lease_payments.platform_fee_pct_at_payment, 0) / 100), 0) AS fees")
            ->first();

        $net = CollectedPayments::BOOKING_NET_SQL;
        $booking = CollectedPayments::bookingIncome()
            ->when($from !== null, fn ($q) => $q->where('booking_payments.paid_at', '>=', $from))
            ->where('booking_payments.paid_at', '<=', $to)
            ->toBase()
            ->selectRaw("COALESCE(SUM({$net}), 0) AS gmv, "
                ."COALESCE(SUM(({$net}) * COALESCE(booking_payments.platform_fee_pct_at_payment, 0) / 100), 0) AS fees")
            ->first();

        // P206.02 (ADR-0057, amendement du 2026-10-24, points 1 et 2) — la pénalité réglée, second
        // agrégat daté par `late_fee_paid_at` ; ses frais ne portent que sur la part réglée par le
        // checkout de la plateforme, relue ligne à ligne par la méthode de la clôture.
        $lateFees = CollectedPayments::lateFeeIncome()
            ->when($from !== null, fn ($q) => $q->where('lease_payments.late_fee_paid_at', '>=', $from))
            ->where('lease_payments.late_fee_paid_at', '<=', $to)
            ->get();
        $settledByPlatform = app(PlatformPayoutService::class)->platformSettledLateFees($lateFees);
        $lateFeeGmv = 0.0;
        $lateFeeFees = 0.0;
        foreach ($lateFees as $payment) {
            $lateFeeGmv += max(0.0, (float) $payment->late_fee_amount - (float) ($payment->late_fee_refund_amount ?? 0));
            $byPlatform = $settledByPlatform[(int) $payment->id] ?? 0.0;
            if ($byPlatform > 0) {
                $lateFeeFees += Currency::roundAmount($byPlatform * (float) ($payment->platform_fee_pct_at_payment ?? 0) / 100, $payment->currency);
            }
        }

        return [
            'gmv' => round((float) $lease->gmv + (float) $booking->gmv + $lateFeeGmv, 2),
            'fees' => round((float) $lease->fees + (float) $booking->fees + $lateFeeFees, 2),
        ];
    }

    /**
     * L'*Encaissé* cumulé à l'instant : la règle de l'instantané (`collected_total_amount`), c'est-à-dire
     * les flux payés datés jusqu'à maintenant. verif-595 m4 — la tuile comptait aussi les paiements sans
     * `paid_at`, que l'instantané ne compte pas : la tendance affichait un écart sans aucun mouvement
     * (ADR-0057 : une seule règle pour la tuile et sa tendance).
     */
    public function collectedTotal(): float
    {
        return $this->flowsBetween(null, now())['gmv'];
    }

    /** Frais ÷ GMV, à 4 décimales ; `null` sans GMV (un taux sur zéro n'est pas zéro). */
    public static function takeRate(float $gmv, float $fees): ?float
    {
        return $gmv > 0 ? round($fees / $gmv, 4) : null;
    }

    /**
     * Les stocks à l'instant : comptes par statut courant, et revenu d'abonnement.
     *
     * @return array<string, int|float>
     */
    public function stocks(CarbonInterface $at): array
    {
        $revenue = $this->reporting->subscriptionRevenueAt($at);

        return [
            'mrr_amount' => $revenue['mrr'],
            'mrr_trialing_amount' => $revenue['mrr_trialing'],
            'active_subscriptions' => $revenue['active_subscriptions'],
            'agencies_total' => Agency::query()->count(),
            'agencies_active' => Agency::query()->where('status', AgencyStatus::Active)->count(),
            'agencies_verified' => Agency::query()->where('is_verified', true)->count(),
            'agencies_suspended' => Agency::query()->where('status', AgencyStatus::Suspended)->count(),
            'users_total' => User::query()->count(),
            'users_active' => User::query()->where('status', UserStatus::Active)->count(),
            // P167.07 (TCK-2087) — « publiés » au sens du catalogue (`Property::public()`, TCK-1115),
            // le filtre `filter[public]=1` de la liste que la tuile ouvre. La série change à compter
            // de ce ticket : les lignes antérieures comptent `status = published` seul.
            'properties_published' => Property::query()->public()->count(),
            'properties_pending_review' => Property::query()->where('status', PropertyStatus::PendingReview)->count(),
            // P162.02 (TCK-1714) — préavis compris : la série change à compter de ce ticket.
            'leases_active' => Lease::query()->whereIn('status', Lease::ONGOING_STATUSES)->count(),
        ];
    }

    /** TCK-3038 — le mois civil de « Ce mois » s'arrête à l'heure de Dakar. */
    public const MONTH_TIMEZONE = 'Africa/Dakar';

    /**
     * TCK-3038 — « Ce mois » de l'accueil de la console : le mois civil courant (heure de Dakar) jusqu'à `$now`, tous
     * les chiffres sur cette MÊME période. `previous` = le mois précédent à la même date : les flux par
     * {@see self::flowsBetween()} sur `[début du mois précédent, même instant du mois précédent]`, les stocks par
     * l'instantané quotidien de ce jour-là (`null` sans ligne ou colonne : TCK-595 a retiré la reconstruction).
     * Montants en chaîne décimale (principe 3). Aucune clé neuve dans {@see self::stocks()}, que `snapshot()` écrit.
     *
     * @return array{period: string, figures: list<array<string, mixed>>}
     */
    public function month(CarbonInterface $now): array
    {
        $to = Carbon::parse($now)->timezone(self::MONTH_TIMEZONE);
        $from = $to->copy()->startOfMonth();
        $previousTo = $to->copy()->subMonthNoOverflow();
        $previousFrom = $previousTo->copy()->startOfMonth();

        $flows = $this->flowsBetween($from->copy()->utc(), $to->copy()->utc());
        $previousFlows = $this->flowsBetween($previousFrom->copy()->utc(), $previousTo->copy()->utc());
        $stocks = $this->stocks($now);
        $revenue = $this->reporting->subscriptionRevenueAt($now);
        $snapshot = PlatformMetricDaily::query()->whereDate('date', $previousTo->toDateString())->first();
        $before = fn (string $column): mixed => $snapshot?->getAttribute($column);
        $amount = fn (mixed $value): ?string => $value === null ? null : number_format((float) $value, 2, '.', '');
        $count = fn (mixed $value): ?int => $value === null ? null : (int) $value;

        return [
            'period' => $from->format('Y-m'),
            'figures' => [
                ['key' => 'collected', 'value' => $amount($flows['gmv']), 'previous' => $amount($previousFlows['gmv'])],
                [
                    'key' => 'mrr',
                    'value' => $amount($stocks['mrr_amount']),
                    'previous' => $amount($before('mrr_amount')),
                    'active_subscriptions' => (int) $stocks['active_subscriptions'],
                ],
                [
                    'key' => 'platform_fees',
                    'value' => $amount($flows['fees']),
                    'previous' => $amount($previousFlows['fees']),
                    'take_rate' => self::takeRate($flows['gmv'], $flows['fees']),
                ],
                [
                    'key' => 'agencies',
                    'value' => (int) $stocks['agencies_total'],
                    'previous' => $count($before('agencies_total')),
                    'verified' => (int) $stocks['agencies_verified'],
                    'suspended' => (int) $stocks['agencies_suspended'],
                    'trialing' => (int) $revenue['trialing_subscriptions'],
                ],
                ['key' => 'properties_published', 'value' => (int) $stocks['properties_published'], 'previous' => $count($before('properties_published'))],
                ['key' => 'users', 'value' => (int) $stocks['users_total'], 'previous' => $count($before('users_total'))],
            ],
        ];
    }

    /**
     * Écrit l'instantané de `$day`. Les flux toujours ; les stocks seulement si `$withStocks` (la
     * veille, mesurée à l'exécution). `upsert` sur `date`, qui ne réécrit que les colonnes mesurées :
     * un rattrapage n'efface jamais les stocks d'une ligne existante.
     */
    public function snapshot(CarbonInterface $day, bool $withStocks): PlatformMetricDaily
    {
        $start = Carbon::parse($day)->startOfDay();
        $end = $start->copy()->endOfDay();
        $flows = $this->flowsBetween($start, $end);

        $values = [
            'date' => $start->toDateString(),
            'gmv_amount' => $flows['gmv'],
            'platform_fees_amount' => $flows['fees'],
            'collected_total_amount' => $this->flowsBetween(null, $end)['gmv'],
        ];
        if ($withStocks) {
            $values += $this->stocks(now()) + ['stocks_captured_at' => now()];
        }

        $now = now();
        PlatformMetricDaily::query()->upsert(
            [$values + ['created_at' => $now, 'updated_at' => $now]],
            ['date'],
            [...array_keys(array_diff_key($values, ['date' => true])), 'updated_at'],
        );

        return PlatformMetricDaily::query()->whereDate('date', $start->toDateString())->firstOrFail();
    }
}
