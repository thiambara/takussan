<?php

namespace App\Services\Reporting;

use App\Models\Agency;
use App\Models\CommissionEntry;
use App\Models\Customer;
use App\Models\Enums\CollaboratorRole;
use App\Models\Enums\CommissionEntryStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\PropertyContactLead;
use App\Models\PropertyVisit;
use App\Models\Task;
use App\Services\Crm\ContactLeadResponseStatsService;
use App\Services\Payments\AmountsByCurrency;
use App\Services\Payout\PayoutCalculator;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * TCK-595 (§6) — une ligne par agent ACTIF de l'agence, sur un mois.
 *
 * Chaque indicateur est UNE requête groupée par agent, quel que soit l'effectif. Le nombre de
 * requêtes ne dépend donc pas de la taille de l'équipe. Les indicateurs de période (baux, ventes,
 * visites, demandes traitées, clients, commissions) lisent le mois demandé. `properties_managed` et `tasks_overdue`
 * sont à date.
 */
class TeamPerformanceService
{
    /** TCK-2865 — les colonnes que `totals` additionne (les autres : `agents`, et le délai, une médiane). */
    private const SUMMED = [
        'leases_signed', 'sales_signed', 'visits_completed', 'leads_handled', 'customers_added',
        'properties_managed', 'tasks_overdue',
    ];

    public function __construct(private readonly ContactLeadResponseStatsService $responseStats) {}

    /**
     * TCK-2865 — chaque ligne porte `median_response_minutes`, le délai de première réponse de l'agent aux demandes
     * du formulaire déposées dans le mois (la mesure de `contact-leads/response-stats` et de `response-time`,
     * {@see ContactLeadResponseStatsService::minutesForTeam()}), `null` sous le seuil. `totals` : `agents` (le
     * nombre de lignes), la somme de chaque colonne de compte ou de montant, et `median_response_minutes`, la
     * médiane de l'équipe sur toutes les demandes de l'agence (jamais la médiane des médianes).
     *
     * @return array{period: string, agents: list<array<string, mixed>>, totals: array<string, mixed>}
     */
    public function forPeriod(Agency $agency, CarbonInterface $month): array
    {
        $from = $month->copy()->startOfMonth();
        $to = $month->copy()->endOfMonth();
        $agencyId = (int) $agency->id;

        $agents = AgentProfile::query()
            ->active()
            ->where('agency_id', $agencyId)
            ->with('user:id,first_name,last_name,username')
            ->orderBy('id')
            ->get();
        $ids = $agents->pluck('user_id')->map(fn ($id) => (int) $id)->all();

        $signed = Lease::query()
            ->where('agency_id', $agencyId)
            ->whereIn('agent_id', $ids)
            ->whereBetween('signed_at', [$from, $to])
            ->whereNotIn('status', [LeaseStatus::Draft->value, LeaseStatus::PendingSignature->value])
            ->toBase()
            ->selectRaw('agent_id, SUM(CASE WHEN type = ? THEN 1 ELSE 0 END) AS sales, SUM(CASE WHEN type = ? THEN 0 ELSE 1 END) AS leases', [LeaseType::Sale->value, LeaseType::Sale->value])
            ->groupBy('agent_id')
            ->get()
            ->keyBy('agent_id');

        $visits = $this->countBy(PropertyVisit::query()
            ->whereIn('agent_id', $ids)
            ->where('status', VisitStatus::Completed->value)
            ->whereBetween('scheduled_at', [$from, $to])
            ->whereHas('property', fn ($q) => $q->where('agency_id', $agencyId)), 'agent_id');

        $customers = $this->countBy(Customer::query()
            ->where('agency_id', $agencyId)
            ->whereIn('added_by_id', $ids)
            ->whereBetween('created_at', [$from, $to]), 'added_by_id');

        $commissions = CommissionEntry::query()
            ->where('agency_id', $agencyId)
            ->whereIn('beneficiary_id', $ids)
            ->where('status', '!=', CommissionEntryStatus::Cancelled->value)
            ->whereBetween('earned_at', [$from, $to])
            ->toBase()
            ->selectRaw('beneficiary_id, currency, SUM(amount) AS total')
            ->groupBy('beneficiary_id', 'currency')
            ->get()
            ->groupBy('beneficiary_id');
        // P268.07 — `commissions_earned` est dans la devise de l'agence ; chaque autre suit dans `other_currencies`.
        $currency = PayoutCalculator::agencyCurrency($agency)->value;
        $inCurrencies = function (iterable $lines) use ($currency): array {
            $amounts = AmountsByCurrency::fromRows($lines, ['commissions_earned' => 'total']);

            return [
                'commissions_earned' => AmountsByCurrency::of($amounts, $currency, 'commissions_earned'),
                'currency' => $currency,
                ...AmountsByCurrency::others($amounts, $currency, ['commissions_earned']),
            ];
        };

        // TCK-2626 — demandes traitées : celles que l'agent a marquées traitées (`handled_by_id`) dans
        // le mois, sur l'agence. Même bornes que les autres colonnes de période.
        $leadsHandled = $this->countBy(PropertyContactLead::query()
            ->where('agency_id', $agencyId)
            ->whereIn('handled_by_id', $ids)
            ->whereBetween('handled_at', [$from, $to]), 'handled_by_id');

        $managed = $this->propertiesManaged($agencyId, $ids);

        // verif-595 m3 — `tasks` n'a pas d'agence : elle se lit sur le parent (client ou bien). Seules
        // les tâches dont le parent est DANS l'agence comptent ; une tâche d'une autre agence, ou sans
        // parent, n'est pas l'activité de cette équipe.
        $overdue = $this->countBy(Task::query()
            ->whereHasMorph('taskable', [Customer::class, Property::class], fn ($parent) => $parent->where('agency_id', $agency->id))
            ->whereIn('assigned_to_id', $ids)
            // P198.01 (TCK-1910) — la règle de la liste : échue avant aujourd'hui.
            ->overdue(), 'assigned_to_id');

        $responseTimes = $this->responseStats->minutesForTeam($agencyId, $ids, $from, $to);

        $rows = $agents->map(function (AgentProfile $profile) use ($signed, $visits, $customers, $commissions, $inCurrencies, $managed, $overdue, $leadsHandled, $responseTimes): array {
            $id = (int) $profile->user_id;
            $user = $profile->user;

            return [
                'user_id' => $id,
                'name' => $user ? (trim($user->first_name.' '.$user->last_name) ?: $user->username) : null,
                'leases_signed' => (int) ($signed[$id]->leases ?? 0),
                'sales_signed' => (int) ($signed[$id]->sales ?? 0),
                'visits_completed' => (int) ($visits[$id] ?? 0),
                'leads_handled' => (int) ($leadsHandled[$id] ?? 0),
                'customers_added' => (int) ($customers[$id] ?? 0),
                ...$inCurrencies($commissions[$id] ?? []),
                'properties_managed' => (int) ($managed[$id] ?? 0),
                'tasks_overdue' => (int) ($overdue[$id] ?? 0),
                'median_response_minutes' => $responseTimes['agents'][$id] ?? null,
            ];
        })->values()->all();

        $totals = ['agents' => count($rows)];
        foreach (self::SUMMED as $column) {
            $totals[$column] = array_sum(array_column($rows, $column));
        }
        $totals = [...$totals, ...$inCurrencies($commissions->flatten(1))];
        $totals['median_response_minutes'] = $responseTimes['team'];

        return [
            'period' => $from->format('Y-m'),
            'agents' => $rows,
            'totals' => $totals,
        ];
    }

    /**
     * Les biens qu'un membre suit dans l'agence, par membre : propriétaire OU collaborateur
     * `agent|manager`, hors des biens sortis du portefeuille. TCK-2665 — extrait de
     * {@see self::forPeriod()} pour que la colonne « Biens suivis » de l'équipe
     * (`UserAdminController`, `include=team_summary`) lise la même définition.
     *
     * @param  list<int>  $ids
     * @return Collection<int|string, mixed>
     */
    public function propertiesManaged(int $agencyId, array $ids): Collection
    {
        // Propriétaire OU collaborateur `agent|manager` : l'UNION dédoublonne le bien que l'agent
        // possède et sur lequel il collabore aussi. P198.04 (TCK-1912) — hors des biens sortis du
        // portefeuille, comme les « Biens gérés » de l'accueil de l'agent (TCK-1359).
        $outOfPortfolio = array_map(static fn (PropertyStatus $s): string => $s->value, Property::OUT_OF_PORTFOLIO_STATUSES);
        $owned = Property::query()
            ->where('agency_id', $agencyId)
            ->whereIn('user_id', $ids)
            ->whereNotIn('status', $outOfPortfolio)
            ->toBase()
            ->select(['id as property_id', 'user_id']);
        $collaborated = PropertyCollaborator::query()
            ->join('properties', 'properties.id', '=', 'property_collaborators.property_id')
            ->whereNull('properties.deleted_at')
            ->where('properties.agency_id', $agencyId)
            ->whereNotIn('properties.status', $outOfPortfolio)
            ->whereIn('property_collaborators.user_id', $ids)
            ->whereIn('property_collaborators.role', [CollaboratorRole::Agent->value, CollaboratorRole::Manager->value])
            ->toBase()
            ->select(['property_collaborators.property_id', 'property_collaborators.user_id']);

        return DB::query()
            ->fromSub($owned->union($collaborated), 'managed')
            ->selectRaw('user_id, COUNT(*) AS n')
            ->groupBy('user_id')
            ->pluck('n', 'user_id');
    }

    /**
     * @param  Builder<Model>  $query
     * @return Collection<int|string, mixed>
     */
    private function countBy(Builder $query, string $column): Collection
    {
        return $query->toBase()
            ->selectRaw("{$column} AS grouped_by, COUNT(*) AS n")
            ->groupBy($column)
            ->pluck('n', 'grouped_by');
    }
}
