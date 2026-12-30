<?php

namespace App\Services\Reporting;

use App\Models\PlatformMetricDaily;
use App\Services\Payments\AmountsByCurrency;
use Carbon\CarbonInterface;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;

/**
 * TCK-3047 — « le rapport du mois » de Rapports (`GET /api/admin/reports/month`) : le revenu RÉEL de la plateforme
 * — commissions sur les flux + abonnements (+ crédits vendus, `null` tant qu'aucun crédit n'a de prix : phase 2
 * d'ADR-0061) —, l'encaissé pour les agences, les agences, les biens publiés et les utilisateurs, avec le mois
 * précédent.
 *
 * **Un seul calcul avec « Ce mois » de l'accueil** (TCK-3038) : le mois COURANT est la relecture de
 * {@see PlatformMetricsSnapshotter::month()} — mêmes chiffres, `previous` compris (le mois précédent à la même
 * date). Un mois PASSÉ est le mois entier : flux par {@see PlatformMetricsSnapshotter::flowsBetween()} (la même
 * fonction), abonnements par {@see PlatformReportingService::subscriptionRevenueAt()} à la fin du mois, comptes par
 * l'instantané quotidien du dernier jour (`null` sans ligne : `stocks()` ne sait compter qu'à l'instant).
 *
 * Montants en chaînes décimales (principe 3). `revenue.total` = commissions + abonnements : c'est l'API qui
 * additionne, jamais le front.
 */
class MonthlyFigures
{
    public function __construct(
        private readonly PlatformMetricsSnapshotter $metrics,
        private readonly PlatformReportingService $reporting,
    ) {}

    /**
     * @param  string|null  $month  `YYYY-MM` ; `null` = le mois courant à l'heure de Dakar
     * @return array<string, mixed>
     */
    public function for(?string $month, CarbonInterface $now): array
    {
        $dakarNow = Carbon::parse($now)->timezone(PlatformMetricsSnapshotter::MONTH_TIMEZONE);
        $current = $dakarNow->format('Y-m');
        $month ??= $current;

        if ($month > $current) {
            throw ValidationException::withMessages(['month' => [__('validation.before_or_equal', [
                'attribute' => 'month', 'date' => $current,
            ])]]);
        }

        $figures = $month === $current ? $this->currentMonth($now) : $this->pastMonth($month);

        return $figures + ['generated_at' => Carbon::parse($now)->toIso8601String()];
    }

    /** Le mois courant : « Ce mois » de l'accueil, relu clé par clé. */
    private function currentMonth(CarbonInterface $now): array
    {
        $home = $this->metrics->month($now);
        $by = collect($home['figures'])->keyBy('key');
        $to = Carbon::parse($now)->timezone(PlatformMetricsSnapshotter::MONTH_TIMEZONE);

        $block = fn (string $which): array => [
            'revenue' => $this->revenue($by['platform_fees'][$which] ?? null, $by['mrr'][$which] ?? null),
            'collected' => $by['collected'][$which] ?? null,
            ...self::otherCurrencies(AmountsByCurrency::merge(
                ['gmv', 'fees'],
                AmountsByCurrency::only($by['collected'] ?? [], [$which => 'gmv']),
                AmountsByCurrency::only($by['platform_fees'] ?? [], [$which => 'fees']),
            )),
            'agencies' => [
                'total' => $by['agencies'][$which] ?? null,
                'verified' => $which === 'value' ? ($by['agencies']['verified'] ?? null) : null,
                'trialing' => $which === 'value' ? ($by['agencies']['trialing'] ?? null) : null,
            ],
            'properties_published' => $by['properties_published'][$which] ?? null,
            'users' => $by['users'][$which] ?? null,
        ];

        $previousTo = $to->copy()->subMonthNoOverflow();

        return [
            'period' => $home['period'],
            'days' => (int) $to->day,
            'partial' => true,
            ...$block('value'),
            'previous' => [
                'period' => $previousTo->format('Y-m'),
                'days' => (int) $previousTo->day,
                'partial' => true,
                ...$block('previous'),
            ],
        ];
    }

    /** Un mois passé, entier ; `previous` = le mois d'avant, entier. */
    private function pastMonth(string $month): array
    {
        $from = Carbon::createFromFormat('!Y-m', $month, PlatformMetricsSnapshotter::MONTH_TIMEZONE);
        $previous = $from->copy()->subMonthNoOverflow();

        return [...$this->wholeMonth($from), 'previous' => $this->wholeMonth($previous)];
    }

    /** @return array<string, mixed> */
    private function wholeMonth(Carbon $from): array
    {
        $to = $from->copy()->endOfMonth();
        $flows = $this->metrics->flowsBetween($from->copy()->utc(), $to->copy()->utc());
        $subscriptions = $this->reporting->subscriptionRevenueAt($to->copy()->utc());
        $snapshot = PlatformMetricDaily::query()->whereDate('date', $to->toDateString())->first();
        $count = fn (string $column): ?int => $snapshot?->getAttribute($column) === null ? null : (int) $snapshot->getAttribute($column);

        return [
            'period' => $from->format('Y-m'),
            'days' => (int) $to->day,
            'partial' => false,
            'revenue' => $this->revenue(self::amount($flows['fees']), self::amount($subscriptions['mrr'])),
            'collected' => self::amount($flows['gmv']),
            ...self::otherCurrencies($flows),
            'agencies' => [
                'total' => $count('agencies_total'),
                'verified' => $count('agencies_verified'),
                'trialing' => (int) $subscriptions['trialing_subscriptions'],
            ],
            'properties_published' => $count('properties_published'),
            'users' => $count('users_total'),
        ];
    }

    /**
     * Le revenu ventilé. `total` est nul dès qu'une part manque : une somme sur une part inconnue n'est pas un total.
     *
     * @return array{total: ?string, commissions: ?string, subscriptions: ?string, credits_sold: null}
     */
    private function revenue(?string $commissions, ?string $subscriptions): array
    {
        return [
            'total' => $commissions === null || $subscriptions === null
                ? null
                : self::amount((float) $commissions + (float) $subscriptions),
            'commissions' => $commissions,
            'subscriptions' => $subscriptions,
            // Tranché à la rédaction (TCK-3047) : aucun crédit n'a de prix avant la phase 2 d'ADR-0061.
            'credits_sold' => null,
        ];
    }

    /**
     * P268.06 — l'encaissé et les commissions des autres devises, en chaînes décimales ; à étaler, vide s'il n'y
     * en a pas. Ils n'entrent ni dans `collected` ni dans `revenue`, qui sont dans la devise de la plateforme.
     *
     * @param  array{other_currencies?: list<array<string, string|float>>}  $flows  la forme de {@see PlatformMetricsSnapshotter::flowsBetween()}
     * @return array{}|array{other_currencies: list<array{currency: string, collected: string, commissions: string}>}
     */
    public static function otherCurrencies(array $flows): array
    {
        return isset($flows['other_currencies']) ? ['other_currencies' => array_map(fn (array $other): array => [
            'currency' => $other['currency'],
            'collected' => self::amount($other['gmv']),
            'commissions' => self::amount($other['fees']),
        ], $flows['other_currencies'])] : [];
    }

    public static function amount(float|int|string|null $value): ?string
    {
        return $value === null ? null : number_format((float) $value, 2, '.', '');
    }
}
