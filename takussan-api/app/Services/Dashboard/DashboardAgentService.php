<?php

namespace App\Services\Dashboard;

use App\Models\Booking;
use App\Models\CommissionEntry;
use App\Models\Customer;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CommissionEntryStatus;
use App\Models\Enums\CustomerPipelineStage;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\TaskStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\Task;
use App\Models\User;
use App\Sorts\TaskPrioritySort;
use App\Support\DayRange;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\SoftDeletingScope;
use Illuminate\Support\Facades\DB;

/**
 * Agent-facing dashboard — CRM pipeline, commissions and pending tasks.
 *
 * TCK-595 (ADR-0049) — deux périmètres, et le mot « mes » ne ment plus :
 *  - `mine` : les biens dont l'agent est `user_id` ou collaborateur `agent|manager` (sans condition
 *    d'`accepted_at`, que rien n'écrit), les clients qu'il a ajoutés, les baux à signer qu'il négocie
 *    (`leases.agent_id`) et SES lignes du grand livre ;
 *  - `agency` : toute l'agence, sous `reports.view_agency` (le contrôleur l'autorise), avec la règle
 *    de la tuile d'agence pour les commissions (ADR-0049 §5).
 *
 * Les tâches, visites et interventions restent personnelles dans les deux périmètres, bornées à
 * l'agence active par leur parent (P127.05, TCK-1361). L'ancien
 * calcul rendait à tout agent le chiffre de l'agence sous le libellé « Mes commissions ».
 */
class DashboardAgentService
{
    public const SCOPE_MINE = 'mine';

    public const SCOPE_AGENCY = 'agency';

    /**
     * TCK-2791 — seules les commissions suivent la période (`commissions_month`, et `commissions_year`, le
     * cumul de l'année du mois servi jusqu'à sa fin) ; le reste est l'état du jour, listé dans
     * `period.as_of_today`. TCK-2865 — sous `last_12_months`, `commissions_month` est la somme des douze mois, et
     * `commissions_year` le cumul de l'année en cours.
     */
    public const ETATS_DU_JOUR = [
        'properties_managed', 'pipeline', 'bookings.pending', 'visits.upcoming_7d', 'visits.today', 'visits.today_items',
        'tasks.open', 'tasks.overdue', 'tasks.today', 'tasks.items',
        'pipeline_ops.pending_bookings', 'pipeline_ops.leases_to_sign', 'pipeline_ops.tasks_today',
        'recent_activity', 'maintenance.open',
        // TCK-2855 — deux états du jour de plus.
        'properties_without_photo', 'finance.commissions_upcoming',
    ];

    public function summary(User $agent, string $scope = self::SCOPE_MINE, ?int $agencyId = null, ?PeriodeDuTableauDeBord $periode = null): array
    {
        $periode ??= PeriodeDuTableauDeBord::moisEnCours();
        $monthStart = $periode->debut;
        $monthEnd = $periode->fin;
        // Le cumul de l'année : celle du mois servi, jusqu'à la fin de l'année en cours (inchangé) ou du mois passé.
        // TCK-2865 — sous `last_12_months`, l'année du DERNIER mois servi (le mois en cours) : la fin de la période,
        // jamais son début (décembre de l'an passé ferait courir le cumul sur deux années).
        $yearStart = $monthEnd->setTimezone(PeriodeDuTableauDeBord::TIMEZONE)->startOfYear()->setTimezone((string) config('app.timezone'));
        $yearEnd = $periode->couvreAujourdhui() ? now()->endOfYear() : $monthEnd;
        $agency = $scope === self::SCOPE_AGENCY && $agencyId !== null;

        $managed = $this->propertyScope($agent, $scope, $agencyId)->toBase()->get(['properties.id', 'properties.status']);
        $managedPropertyIds = $managed->pluck('id');

        // P127.04 (TCK-1359) — les biens gérés sont ceux du portefeuille : un bien archivé ou vendu
        // n'en est plus. Les autres lectures du périmètre (réservations…) gardent tous les biens.
        $outOfPortfolio = array_map(static fn (PropertyStatus $s): string => $s->value, Property::OUT_OF_PORTFOLIO_STATUSES);
        $inPortfolio = $managed->whereNotIn('status', $outOfPortfolio);
        $propertiesManaged = $inPortfolio->count();

        // TCK-2855 — parmi ces biens gérés (la même liste), ceux qui n'ont aucune photo (collection `photos`).
        $propertiesWithoutPhoto = $inPortfolio->isEmpty() ? 0 : Property::query()
            ->whereIn('properties.id', $inPortfolio->pluck('id'))
            ->whereDoesntHave('media', fn (Builder $m) => $m->where('collection_name', 'photos'))
            ->count();

        $pipelineScope = Customer::query();
        if ($agency) {
            $pipelineScope->where('agency_id', $agencyId);
        } else {
            $pipelineScope->where('added_by_id', $agent->id)
                ->when($agencyId !== null, fn ($q) => $q->where('agency_id', $agencyId));
        }

        // Single grouped COUNT instead of one query per pipeline stage
        // (mirrors PipelineStatsService::stageCounts).
        $stageCounts = (clone $pipelineScope)
            ->selectRaw('pipeline_stage, COUNT(*) as total')
            ->groupBy('pipeline_stage')
            ->pluck('total', 'pipeline_stage')
            ->toArray();

        $pipeline = [];
        foreach (CustomerPipelineStage::cases() as $stage) {
            $pipeline[$stage->value] = (int) ($stageCounts[$stage->value] ?? 0);
        }

        $pendingBookings = Booking::whereIn('property_id', $managedPropertyIds)
            ->where('status', BookingStatus::Pending)
            ->count();

        // P127.05 (TCK-1361) — tâches, visites et interventions restent celles de l'agent, mais
        // bornées à l'agence active par leur parent, comme ses clients et ses baux : une tâche sur un
        // client d'une autre agence n'est pas à côté des chiffres de celle-ci. Une tâche n'a pas
        // d'agence : elle se lit sur son parent (client, bien, ou réservation pour une tâche de
        // remboursement), comme `TeamPerformanceService` ; sans parent, elle n'est d'aucune agence.
        // Un parent supprimé en douceur garde son agence : seule la frontière d'agence change.
        $inAgency = fn (Builder $parent) => $parent->withoutGlobalScope(SoftDeletingScope::class)->where('agency_id', $agencyId);
        // TCK-1733 (P167.04) — la borne vit sur `Task`, que le filtre `assigned_to=me` de la liste lit aussi.
        $taskInAgency = fn (Builder $q) => $q->parentInAgency($agencyId);
        $propertyInAgency = fn (Builder $q) => $agencyId === null ? $q : $q->whereHas('property', $inAgency);

        // Une visite confirmée est à venir autant qu'une visite planifiée.
        $upcomingVisits = PropertyVisit::where('agent_id', $agent->id)
            ->tap($propertyInAgency)
            ->whereIn('status', [VisitStatus::Scheduled->value, VisitStatus::Confirmed->value])
            ->whereBetween('scheduled_at', [now(), now()->addDays(7)])
            ->count();

        $leasesToSign = $agencyId === null ? 0 : Lease::query()
            ->where('agency_id', $agencyId)
            ->where('status', LeaseStatus::PendingSignature->value)
            ->when(! $agency, fn ($q) => $q->where('agent_id', $agent->id))
            ->count();

        if ($agency) {
            $commissionsMonth = array_sum(DashboardAgencyService::commissionByCurrency($agencyId, $monthStart, $monthEnd));
            $commissionsYear = array_sum(DashboardAgencyService::commissionByCurrency($agencyId, $yearStart, $yearEnd));
        } else {
            $commissionsMonth = $this->ledgerTotal($agent, $agencyId, $monthStart, $monthEnd);
            $commissionsYear = $this->ledgerTotal($agent, $agencyId, $yearStart, $yearEnd);
        }

        // TCK-2855 — SES lignes du grand livre dues et non versées, quelle que soit leur date : l'état du
        // jour, dans les deux périmètres (« à venir » se dit de l'agent, jamais de l'agence).
        $commissionsUpcoming = round((float) CommissionEntry::query()
            ->where('beneficiary_id', $agent->id)
            ->where('status', CommissionEntryStatus::Due->value)
            ->when($agencyId !== null, fn ($q) => $q->where('agency_id', $agencyId))
            ->sum('amount'), 2);

        // Tasks owned by the agent
        $openTasks = Task::where('assigned_to_id', $agent->id)
            ->tap($taskInAgency)
            ->whereIn('status', [TaskStatus::Open, TaskStatus::InProgress])
            ->count();

        // P198.01 (TCK-1910) — la règle de la liste : échue avant aujourd'hui, pas avant maintenant.
        $overdueTasks = Task::where('assigned_to_id', $agent->id)
            ->tap($taskInAgency)
            ->overdue()
            ->count();

        $tasksToday = Task::where('assigned_to_id', $agent->id)
            ->tap($taskInAgency)
            ->whereIn('status', [TaskStatus::Open, TaskStatus::InProgress])
            ->where('due_at', '>=', DayRange::start(today()))
            ->where('due_at', '<', DayRange::after(today()))
            ->count();

        $taskList = Task::where('assigned_to_id', $agent->id)
            ->tap($taskInAgency)
            ->whereIn('status', [TaskStatus::Open, TaskStatus::InProgress])
            ->with('taskable')
            ->orderByRaw('due_at IS NULL, due_at asc')
            // P134.01 (TCK-1260) — sur le rang de l'enum, pas sur la chaîne.
            ->tap(fn ($query) => TaskPrioritySort::apply($query, descending: true))
            ->limit(5)
            ->get()
            ->map(fn (Task $task) => [
                'id' => $task->id,
                'title' => $task->title,
                'priority' => $task->priority?->value,
                'due_at' => $task->due_at?->toIso8601String(),
                'customer' => $task->taskable instanceof Customer
                    ? [
                        'id' => $task->taskable->id,
                        'name' => $task->taskable->full_name,
                    ]
                    : null,
            ])
            ->values()
            ->all();

        $visitsToday = PropertyVisit::where('agent_id', $agent->id)
            ->tap($propertyInAgency)
            ->where('scheduled_at', '>=', DayRange::start(today()))
            ->where('scheduled_at', '<', DayRange::after(today()))
            ->whereNotIn('status', [VisitStatus::Cancelled->value, VisitStatus::NoShow->value])
            ->with(['property:id,title', 'customer:id,first_name,last_name'])
            ->orderBy('scheduled_at')
            ->limit(5)
            ->get()
            ->map(fn (PropertyVisit $visit) => [
                'id' => $visit->id,
                'scheduled_at' => $visit->scheduled_at?->toIso8601String(),
                'status' => $visit->status?->value,
                'property' => $visit->property
                    ? ['id' => $visit->property->id, 'title' => $visit->property->title]
                    : null,
                'requester' => $visit->customer
                    ? ['id' => $visit->customer->id, 'name' => $visit->customer->full_name]
                    : ['name' => $visit->visitor_name],
            ])
            ->values()
            ->all();

        $recentActivity = Task::where('assigned_to_id', $agent->id)
            ->tap($taskInAgency)
            ->latest('updated_at')
            ->limit(5)
            ->get()
            ->map(fn (Task $task) => [
                'id' => $task->id,
                'label' => $task->title,
                'type' => 'task',
                'at' => $task->updated_at?->toIso8601String(),
            ])
            ->values()
            ->all();

        $openMaintenance = MaintenanceRequest::where('assigned_to', $agent->id)
            ->tap($propertyInAgency)
            ->open()
            ->count();

        return [
            'agent_id' => $agent->id,
            'agency_id' => $agencyId,
            'scope' => $agency ? self::SCOPE_AGENCY : self::SCOPE_MINE,
            'period' => $periode->enTete(self::ETATS_DU_JOUR),
            'properties_managed' => $propertiesManaged,
            'properties_without_photo' => $propertiesWithoutPhoto,
            'pipeline' => $pipeline,
            'bookings' => [
                'pending' => $pendingBookings,
            ],
            'visits' => [
                'upcoming_7d' => $upcomingVisits,
                'today' => count($visitsToday),
                'today_items' => $visitsToday,
            ],
            'finance' => [
                'commissions_month' => round($commissionsMonth, 2),
                'commissions_year' => round($commissionsYear, 2),
                'commissions_upcoming' => $commissionsUpcoming,
            ],
            'tasks' => [
                'open' => $openTasks,
                'overdue' => $overdueTasks,
                'today' => $tasksToday,
                'items' => $taskList,
            ],
            'pipeline_ops' => [
                'pending_bookings' => $pendingBookings,
                'leases_to_sign' => $leasesToSign,
                'tasks_today' => $tasksToday,
            ],
            'recent_activity' => $recentActivity,
            'maintenance' => [
                'open' => $openMaintenance,
            ],
        ];
    }

    /**
     * Une requête groupée par série, quel que soit `months` : commissions (grand livre pour `mine`,
     * la base de chaque bail activé pour `agency`, figée au grand livre dès qu'il y a une ligne) et baux signés.
     */
    public function monthlyTimeseries(User $agent, int $months = 12, string $scope = self::SCOPE_MINE, ?int $agencyId = null): array
    {
        $months = max(1, min($months, 36));
        // TCK-1860 — sans débordement, comme le bailleur et l'agence : le 31, « onze mois plus tôt »
        // tomberait sur le 1er du mois suivant, et la série finirait sur un mois à venir.
        $start = now()->subMonthsNoOverflow($months - 1)->startOfMonth();
        $end = now()->endOfMonth();
        $agency = $scope === self::SCOPE_AGENCY && $agencyId !== null;

        $labels = [];
        for ($i = 0; $i < $months; $i++) {
            $labels[] = $start->copy()->addMonths($i)->format('Y-m');
        }

        $signed = Lease::query()
            ->whereBetween('signed_at', [$start, $end])
            ->whereNotIn('status', [LeaseStatus::Draft->value, LeaseStatus::PendingSignature->value])
            ->when($agencyId !== null, fn ($q) => $q->where('agency_id', $agencyId))
            ->when(! $agency, fn ($q) => $q->where('agent_id', $agent->id));

        if ($agency) {
            $commissionRows = DB::query()
                ->fromSub(DashboardAgencyService::commissionBasesBetween($agencyId, $start, $end), 'bases')
                ->selectRaw("to_char(signed_at, 'YYYY-MM') AS m, COALESCE(SUM(base), 0) AS v")
                ->groupBy('m')->pluck('v', 'm');
        } else {
            $commissionRows = CommissionEntry::query()
                ->where('beneficiary_id', $agent->id)
                ->where('status', '!=', CommissionEntryStatus::Cancelled->value)
                ->whereBetween('earned_at', [$start, $end])
                ->when($agencyId !== null, fn ($q) => $q->where('agency_id', $agencyId))
                ->toBase()
                ->selectRaw("to_char(earned_at, 'YYYY-MM') AS m, COALESCE(SUM(amount), 0) AS v")
                ->groupBy('m')->pluck('v', 'm');
        }

        $signedRows = $signed->toBase()
            ->selectRaw("to_char(signed_at, 'YYYY-MM') AS m, COUNT(*) AS v")
            ->groupBy('m')->pluck('v', 'm');

        return [
            'months' => $labels,
            'commissions' => array_map(fn (string $m) => round((float) ($commissionRows[$m] ?? 0), 2), $labels),
            'signed_leases' => array_map(fn (string $m) => (int) ($signedRows[$m] ?? 0), $labels),
        ];
    }

    /**
     * Les biens du périmètre : toute l'agence, ou ceux dont l'agent est `user_id` ou collaborateur
     * `agent|manager` — dans son agence active quand il en a une.
     *
     * @return Builder<Property>
     */
    private function propertyScope(User $agent, string $scope, ?int $agencyId): Builder
    {
        if ($scope === self::SCOPE_AGENCY && $agencyId !== null) {
            return Property::query()->where('agency_id', $agencyId);
        }

        // TCK-1735 (P167.05) — la règle vit sur `Property`, que le filtre `managed_by=me` des réservations lit aussi.
        return Property::query()->managedBy($agent, $agencyId);
    }

    /** Σ des lignes du grand livre de l'agent sur la période, hors lignes annulées. */
    private function ledgerTotal(User $agent, ?int $agencyId, CarbonInterface $from, CarbonInterface $to): float
    {
        return round((float) CommissionEntry::query()
            ->where('beneficiary_id', $agent->id)
            ->where('status', '!=', CommissionEntryStatus::Cancelled->value)
            ->whereBetween('earned_at', [$from, $to])
            ->when($agencyId !== null, fn ($q) => $q->where('agency_id', $agencyId))
            ->sum('amount'), 2);
    }
}
