<?php

namespace App\Services\Commission;

use App\Models\Agency;
use App\Models\CommissionEntry;
use App\Models\Enums\CommissionEntryStatus;
use App\Models\Enums\Currency;
use App\Models\User;
use App\Services\Payments\AmountsByCurrency;
use App\Services\Payout\PayoutCalculator;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * TCK-2661 (ADR-0049 §3) — le point des commissions PAR BÉNÉFICIAIRE : ce qu'on lui doit (montant,
 * nombre de lignes, la plus ancienne), ce qu'on lui a payé sur le mois et sur l'année, et son
 * dernier paiement. Le périmètre est celui du relevé, `CommissionEntry::scopeVisibleTo` : l'admin
 * lit toute l'agence, l'agent sa seule entrée. Deux requêtes, quel que soit le nombre de
 * bénéficiaires.
 *
 * Les mois et années se lisent à l'heure de Dakar. P268.07 — chaque ligne porte la devise de son bail :
 * les montants sont dans celle de l'agence (`currency`), chaque autre suit dans `other_currencies`, sans
 * somme commune. `due_count` couvre toutes les devises.
 */
class CommissionSummaryService
{
    private const AMOUNTS = ['due_amount', 'paid_month', 'paid_year'];

    /**
     * @return list<array{beneficiary: array{id: int, name: string}, currency: string, other_currencies?: list<array<string, string|float>>, due_amount: float, due_count: int, oldest_due_earned_at: ?CarbonImmutable, paid_month: float, paid_year: float, last_paid: ?array{at: CarbonImmutable, method: ?string}}>
     */
    public function forUser(User $user, string $month, string $year): array
    {
        $tz = CommissionEntry::DATE_TIMEZONE;
        $appTz = config('app.timezone');
        $monthStart = CarbonImmutable::createFromFormat('!Y-m', $month, $tz)->setTimezone($appTz);
        $yearStart = CarbonImmutable::createFromFormat('!Y', $year, $tz)->setTimezone($appTz);
        $due = CommissionEntryStatus::Due->value;
        $paid = CommissionEntryStatus::Paid->value;

        $rows = CommissionEntry::query()->visibleTo($user)
            ->toBase()
            ->selectRaw('beneficiary_id, currency')
            ->selectRaw('COALESCE(SUM(amount) FILTER (WHERE status = ?), 0) AS due_amount', [$due])
            ->selectRaw('COUNT(*) FILTER (WHERE status = ?) AS due_count', [$due])
            ->selectRaw('MIN(earned_at) FILTER (WHERE status = ?) AS oldest_due_earned_at', [$due])
            ->selectRaw('COALESCE(SUM(amount) FILTER (WHERE status = ? AND paid_at >= ? AND paid_at < ?), 0) AS paid_month', [$paid, $monthStart, $monthStart->addMonth()])
            ->selectRaw('COALESCE(SUM(amount) FILTER (WHERE status = ? AND paid_at >= ? AND paid_at < ?), 0) AS paid_year', [$paid, $yearStart, $yearStart->addYear()])
            ->groupBy('beneficiary_id', 'currency')
            ->get()
            ->groupBy('beneficiary_id');

        if ($rows->isEmpty()) {
            return [];
        }

        // Le dernier paiement de chacun : une ligne par bénéficiaire (`DISTINCT ON`).
        $lastPaid = CommissionEntry::query()->visibleTo($user)
            ->toBase()
            ->where('status', $paid)
            ->whereNotNull('paid_at')
            ->selectRaw('DISTINCT ON (beneficiary_id) beneficiary_id, paid_at, payment_method')
            ->orderBy('beneficiary_id')
            ->orderByDesc('paid_at')
            ->orderByDesc('id')
            ->get()
            ->keyBy('beneficiary_id');

        $users = User::query()->withTrashed()->whereKey($rows->keys()->all())
            ->get(['id', 'first_name', 'last_name', 'username'])->keyBy('id');

        $agency = Agency::query()->find($user->staffAgencyId());
        $currency = ($agency !== null ? PayoutCalculator::agencyCurrency($agency) : Currency::default())->value;

        $out = $rows->map(function (Collection $ofPerson, int $id) use ($lastPaid, $users, $currency): array {
            $person = $users->get($id);
            $last = $lastPaid->get($id);
            $oldest = $ofPerson->pluck('oldest_due_earned_at')->filter()->min();
            $amounts = AmountsByCurrency::fromRows($ofPerson, array_combine(self::AMOUNTS, self::AMOUNTS));

            return [
                'beneficiary' => ['id' => $id, 'name' => $person !== null ? ($person->full_name ?: (string) $person->username) : ''],
                'currency' => $currency,
                'due_amount' => AmountsByCurrency::of($amounts, $currency, 'due_amount'),
                'due_count' => (int) $ofPerson->sum('due_count'),
                'oldest_due_earned_at' => $oldest !== null ? CarbonImmutable::parse($oldest, config('app.timezone')) : null,
                'paid_month' => AmountsByCurrency::of($amounts, $currency, 'paid_month'),
                'paid_year' => AmountsByCurrency::of($amounts, $currency, 'paid_year'),
                ...AmountsByCurrency::others($amounts, $currency, self::AMOUNTS),
                'last_paid' => $last !== null ? ['at' => CarbonImmutable::parse($last->paid_at, config('app.timezone')), 'method' => $last->payment_method] : null,
            ];
        });

        // Le plus dû d'abord, dans la devise de l'agence ; à montant égal, par identifiant (ordre stable).
        $out = $out->values()->all();
        usort($out, fn (array $a, array $b) => [$b['due_amount'], $a['beneficiary']['id']] <=> [$a['due_amount'], $b['beneficiary']['id']]);

        return $out;
    }
}
