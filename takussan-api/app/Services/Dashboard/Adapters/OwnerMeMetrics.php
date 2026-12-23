<?php

namespace App\Services\Dashboard\Adapters;

use App\Contracts\DashboardMetrics;
use App\Models\User;
use App\Services\Dashboard\DashboardOwnerService;
use App\Services\Payments\AmountsByCurrency;

class OwnerMeMetrics implements DashboardMetrics
{
    public function __construct(private readonly DashboardOwnerService $service) {}

    public function role(): string
    {
        return 'owner';
    }

    public function metrics(User $user): array
    {
        $s = $this->service->summary($user);

        return [
            'portfolio_total' => $s['portfolio']['total'] ?? 0,
            'portfolio_rented' => $s['portfolio']['rented'] ?? 0,
            'portfolio_available' => $s['portfolio']['available'] ?? 0,
            'leases_active' => $s['leases']['active'] ?? 0,
            'bookings_pending' => $s['bookings']['pending'] ?? 0,
            // P268.06 — la devise de ces montants ; une autre devise suit dans `other_currencies`.
            'currency' => $s['finance']['currency'] ?? null,
            'cashflow_month' => $s['finance']['cashflow_month'] ?? 0.0,
            'expected_monthly' => $s['finance']['expected_monthly'] ?? 0.0,
            'overdue_count' => $s['finance']['overdue_count'] ?? 0,
            'overdue_amount' => $s['finance']['overdue_amount'] ?? 0.0,
            ...AmountsByCurrency::only($s['finance'] ?? [], ['cashflow_month', 'expected_monthly', 'overdue_amount']),
            // TCK-2623 — « Loyers de novembre : 8 reçus sur 14 » (`DashboardOwnerService::bauxEtLoyersDuMois`) ;
            // TCK-2774 — « · 3 en retard · 3 à venir », sur le même mois ; TCK-2820 — « 1 reçu puis remboursé ».
            'rent_month' => $s['finance']['rent_month'] ?? [
                'received_count' => 0, 'expected_count' => 0, 'received_amount' => 0.0,
                'overdue_count' => 0, 'overdue_amount' => 0.0, 'upcoming_count' => 0, 'upcoming_amount' => 0.0,
                'refunded_count' => 0, 'refunded_amount' => 0.0,
            ],
            'occupancy_rate_percent' => $s['occupancy']['rate_percent'] ?? null,
        ];
    }

    public function sections(User $user): array
    {
        return ['portfolio', 'cashflow', 'payouts'];
    }
}
