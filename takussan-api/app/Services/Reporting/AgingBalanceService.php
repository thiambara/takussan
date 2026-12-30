<?php

namespace App\Services\Reporting;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\Currency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\User;
use App\Services\Dashboard\CollectedPayments;
use App\Services\Payments\AmountsByCurrency;
use App\Services\Payout\FacturesDuBailleur;
use Illuminate\Support\Collection;

/**
 * TCK-595 (§7, AD17) — la balance âgée des impayés d'une agence, et les cautions qu'elle détient.
 *
 * La règle est celle de la tuile « Impayés » (*Impayé*, {@see CollectedPayments::leaseOwed()}) :
 * une échéance `pending` OU `late` échue, jamais une restitution de caution. Lire `status = late`
 * seul, comme l'onglet le faisait, rendait vide une agence dont les baux n'ont pas de pénalité de
 * retard : rien ne fait passer leurs loyers à `late`.
 *
 * TCK-3192 (P258.03) — chaque montant est celui de la devise de l'agence, les autres suivent dans
 * `other_currencies` ({@see AmountsByCurrency}) ; les comptes portent sur toutes.
 *
 * Deux requêtes groupées pour la balance (tranches, puis noms), une pour les cautions, quel que
 * soit le nombre de locataires ou de bailleurs.
 */
class AgingBalanceService
{
    public const GROUP_TENANT = 'tenant';

    public const GROUP_LANDLORD = 'landlord';

    /** Tranches de retard, en jours (bornes incluses), dans l'ordre d'affichage. */
    public const BUCKETS = [
        '1_30' => [1, 30],
        '31_60' => [31, 60],
        '61_90' => [61, 90],
        '90_plus' => [91, null],
    ];

    /**
     * TCK-2866 — `$landlordId` : la balance d'UN bailleur de l'agence (`leases.landlord_id`), la même
     * lecture que l'écran et le PDF qu'on lui envoie ; ses cautions aussi.
     *
     * @return array<string, mixed>
     */
    public function forAgency(Agency $agency, string $groupBy = self::GROUP_TENANT, ?int $landlordId = null): array
    {
        $today = now()->toDateString();
        $currency = self::currencyOf($agency);
        $key = $groupBy === self::GROUP_LANDLORD ? 'leases.landlord_id' : 'lease_payments.payer_id';

        $case = 'CASE';
        $bindings = [];
        foreach (self::BUCKETS as $label => [$min, $max]) {
            $case .= $max === null
                ? " WHEN (?::date - lease_payments.due_date) >= {$min} THEN '{$label}'"
                : " WHEN (?::date - lease_payments.due_date) BETWEEN {$min} AND {$max} THEN '{$label}'";
            $bindings[] = $today;
        }
        $case .= ' END';

        $rows = CollectedPayments::leaseOwed()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where('leases.agency_id', $agency->id)
            ->when($landlordId !== null, fn ($q) => $q->where('leases.landlord_id', $landlordId))
            ->whereDate('lease_payments.due_date', '<', $today)
            ->toBase()
            ->selectRaw("{$key} AS group_id, {$case} AS bucket, lease_payments.currency AS currency, COUNT(*) AS n, SUM(".CollectedPayments::OWED_REMAINING_SQL.') AS total', $bindings)
            ->groupBy('group_id', 'bucket', 'lease_payments.currency')
            ->get();

        $names = $this->names($groupBy, $rows->pluck('group_id')->filter()->unique()->values()->all());

        $empty = fn (): array => array_map(fn () => ['count' => 0, 'by_currency' => []], self::BUCKETS);
        $buckets = $empty();
        $groups = [];
        foreach ($rows as $row) {
            $id = $row->group_id !== null ? (int) $row->group_id : null;
            $groups[$id ?? 0] ??= ['id' => $id, 'name' => $id !== null ? ($names[$id] ?? null) : null, 'buckets' => $empty()];
            $add = function (array &$cell) use ($row): void {
                $cell['count'] += (int) $row->n;
                $cell['by_currency'][$row->currency]['amount'] = ($cell['by_currency'][$row->currency]['amount'] ?? 0.0) + (float) $row->total;
            };
            $add($buckets[$row->bucket]);
            $add($groups[$id ?? 0]['buckets'][$row->bucket]);
        }

        $total = function (array $cells): array {
            $sum = ['count' => 0, 'by_currency' => []];
            foreach ($cells as $cell) {
                $sum['count'] += $cell['count'];
                foreach ($cell['by_currency'] as $of => $amounts) {
                    $sum['by_currency'][$of]['amount'] = ($sum['by_currency'][$of]['amount'] ?? 0.0) + $amounts['amount'];
                }
            }

            return $sum;
        };
        $present = fn (array $cell): array => [
            'count' => $cell['count'],
            'amount' => AmountsByCurrency::of($cell['by_currency'], $currency),
            ...AmountsByCurrency::others($cell['by_currency'], $currency),
        ];
        $groups = array_map(fn (array $g) => [
            ...$g,
            'buckets' => array_map($present, $g['buckets']),
            'total' => $present($total($g['buckets'])),
        ], array_values($groups));
        usort($groups, fn (array $a, array $b) => self::rank($b['total']) <=> self::rank($a['total']));

        return [
            'as_of' => $today,
            'group_by' => $groupBy,
            'currency' => $currency,
            'buckets' => array_map($present, $buckets),
            'total' => $present($total($buckets)),
            'rows' => $groups,
            'landlord_id' => $landlordId,
            'deposits_held' => $this->depositsHeld($agency, $landlordId),
        ];
    }

    private static function currencyOf(Agency $agency): string
    {
        return $agency->currency?->value ?? Currency::default()->value;
    }

    /**
     * Le rang d'une ligne : son montant dans la devise de l'agence, puis le plus gros dans une autre. Deux
     * devises ne s'additionnent pas, même pour trier.
     *
     * @param  array<string, mixed>  $cell
     * @return array{0: float, 1: float}
     */
    private static function rank(array $cell): array
    {
        return [$cell['amount'], max([0.0, ...array_column($cell['other_currencies'] ?? [], 'amount')])];
    }

    /**
     * Cautions encaissées moins cautions restituées, payées, sur les baux de l'agence : la règle de
     * `finance.deposits_held` (`PortfolioMetrics::depositsHeld`), au global et par bailleur.
     *
     * @return array<string, mixed> `total` et `by_landlord` (`landlord_id`, `name`, `amount`), chacun avec ses `other_currencies`
     */
    public function depositsHeld(Agency $agency, ?int $landlordId = null): array
    {
        $currency = self::currencyOf($agency);
        $held = LeasePayment::query()
            ->join('leases', 'leases.id', '=', 'lease_payments.lease_id')
            ->whereNull('leases.deleted_at')
            ->where('leases.agency_id', $agency->id)
            ->when($landlordId !== null, fn ($q) => $q->where('leases.landlord_id', $landlordId))
            ->heldDepositMovements()
            // P351.02 (ADR-0159, point 4) — la caution que le bailleur a reçue est détenue par lui, pas par l'agence.
            ->where('lease_payments.received_by_landlord', false)
            ->toBase()
            ->selectRaw('leases.landlord_id AS landlord_id, lease_payments.currency AS currency, SUM(CASE WHEN lease_payments.payment_type = ? THEN -lease_payments.amount ELSE lease_payments.amount END) AS held', [LeasePaymentType::DepositRefund->value])
            ->groupBy('leases.landlord_id', 'lease_payments.currency')
            ->get()
            // ADR-0152 (TCK-3756) — la caution déclarée versée avant Takussan est détenue sans échéance.
            ->concat(Lease::query()
                ->where('agency_id', $agency->id)
                ->when($landlordId !== null, fn ($q) => $q->where('landlord_id', $landlordId))
                ->cautionReprise()
                ->toBase()
                ->selectRaw('landlord_id, currency, SUM(deposit_amount) AS held')
                ->groupBy('landlord_id', 'currency')
                ->get())
            // P355.04 — la part retenue, sa facture réglée, revient au bailleur : elle n'est plus détenue.
            ->concat(FacturesDuBailleur::reglees(FacturesDuBailleur::RETENUE)
                ->whereNull('leases.deleted_at')
                ->where('leases.agency_id', $agency->id)
                ->when($landlordId !== null, fn ($q) => $q->where('leases.landlord_id', $landlordId))
                ->toBase()
                ->select('leases.landlord_id', 'invoices.currency')
                ->selectRaw('-SUM(invoices.total_amount) AS held')
                ->groupBy('leases.landlord_id', 'invoices.currency')
                ->get());

        $names = $this->names(self::GROUP_LANDLORD, $held->pluck('landlord_id')->filter()->unique()->values()->all());
        $amounts = function (Collection $rows, string $key) use ($currency): array {
            $byCurrency = AmountsByCurrency::fromRows($rows, ['amount' => 'held']);

            return [$key => AmountsByCurrency::of($byCurrency, $currency), ...AmountsByCurrency::others($byCurrency, $currency)];
        };
        $rows = $held
            ->groupBy(fn ($row) => (int) $row->landlord_id)
            ->map(fn (Collection $rows, int $id) => [
                'landlord_id' => $id !== 0 ? $id : null,
                'name' => $names[$id] ?? null,
                ...$amounts($rows, 'amount'),
            ])
            ->filter(fn (array $row) => $row['amount'] != 0.0 || isset($row['other_currencies']))
            ->sort(fn (array $a, array $b) => self::rank($b) <=> self::rank($a))
            ->values()
            ->all();

        return [...$amounts($held, 'total'), 'by_landlord' => $rows];
    }

    /**
     * @param  list<int|string>  $ids
     * @return array<int, string>
     */
    private function names(string $groupBy, array $ids): array
    {
        if ($ids === []) {
            return [];
        }

        $model = $groupBy === self::GROUP_LANDLORD ? User::query() : Customer::query()->withTrashed();

        return $model->whereIn('id', $ids)
            ->get(['id', 'first_name', 'last_name'])
            ->mapWithKeys(fn ($m) => [(int) $m->id => trim($m->first_name.' '.$m->last_name)])
            ->all();
    }
}
