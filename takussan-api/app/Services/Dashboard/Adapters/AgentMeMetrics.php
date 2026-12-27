<?php

namespace App\Services\Dashboard\Adapters;

use App\Contracts\DashboardMetrics;
use App\Models\User;
use App\Services\Dashboard\DashboardAgentService;
use App\Services\Payments\AmountsByCurrency;

class AgentMeMetrics implements DashboardMetrics
{
    public function __construct(private readonly DashboardAgentService $service) {}

    public function role(): string
    {
        return 'agent';
    }

    public function metrics(User $user): array
    {
        $s = $this->service->summary($user, DashboardAgentService::SCOPE_MINE, $user->staffAgencyId());
        $pipeline = is_array($s['pipeline'] ?? null) ? $s['pipeline'] : [];

        return [
            'properties_managed' => $s['properties_managed'] ?? 0,
            // TCK-2855 — « 3 sans photo » et « 310 000 F à venir » sous les chiffres de l'agent.
            'properties_without_photo' => $s['properties_without_photo'] ?? 0,
            'commissions_upcoming' => $s['finance']['commissions_upcoming'] ?? 0.0,
            // P268.07 — la devise de ces montants ; une autre devise suit dans `other_currencies`.
            'currency' => $s['finance']['currency'] ?? null,
            ...AmountsByCurrency::only($s['finance'] ?? [], ['commissions_month', 'commissions_upcoming']),
            'pipeline_total' => array_sum($pipeline),
            'pipeline_by_stage' => $pipeline,
            'bookings_pending' => $s['bookings']['pending'] ?? 0,
            'visits_upcoming_7d' => $s['visits']['upcoming_7d'] ?? 0,
            'commissions_month' => $s['finance']['commissions_month'] ?? 0.0,
            'tasks_open' => $s['tasks']['open'] ?? 0,
            'tasks_overdue' => $s['tasks']['overdue'] ?? 0,
            'maintenance_open' => $s['maintenance']['open'] ?? 0,
        ];
    }

    public function sections(User $user): array
    {
        return ['pipeline', 'tasks', 'visits'];
    }
}
