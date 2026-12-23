<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Lease;
use App\Models\Property;
use App\Services\Dashboard\DashboardAgencyService;
use App\Services\Payments\AmountsByCurrency;
use App\Services\Payout\PayoutCalculator;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Lightweight read-only stats for an agency dashboard.
 *
 * Intentionally uses simple aggregate queries — no cache for MVP. Access:
 * `reports.view_agency` at the agency (`AgencyPolicy::viewReports`, TCK-595),
 * or super_admin.
 *
 * Route: GET /api/agencies/{agency}/stats
 */
class AgencyStatsController extends Controller
{
    public function show(Request $request, Agency $agency): JsonResponse
    {
        // TCK-595 (ADR-0049 §4) — la même garde que `GET /api/dashboard/agency`.
        $this->authorize('viewReports', $agency);

        $monthStart = now()->startOfMonth();
        $monthEnd = now()->endOfMonth();

        $propertiesCount = Property::where('agency_id', $agency->id)->count();
        $membersCount = DashboardAgencyService::membersCount((int) $agency->id);
        $customersCount = Customer::where('agency_id', $agency->id)->count();

        // P162.02 (TCK-1714) — le bail en préavis reste en cours.
        $activeLeasesCount = Lease::where('agency_id', $agency->id)
            ->whereIn('status', Lease::ONGOING_STATUSES)
            ->count();

        // TCK-595 (ADR-0049 §5) — la même règle que la tuile du tableau de bord d'agence.
        $commissions = AmountsByCurrency::byKey([
            'commission_month' => DashboardAgencyService::commissionByCurrency((int) $agency->id, $monthStart, $monthEnd),
        ]);
        $currency = PayoutCalculator::agencyCurrency($agency)->value;

        return $this->json([
            'data' => [
                'agency_id' => $agency->id,
                'period' => [
                    'start' => $this->instant($monthStart),
                    'end' => $this->instant($monthEnd),
                ],
                'properties_count' => $propertiesCount,
                'members_count' => $membersCount,
                'customers_count' => $customersCount,
                'active_leases_count' => $activeLeasesCount,
                'currency' => $currency,
                'commission_month' => AmountsByCurrency::of($commissions, $currency, 'commission_month'),
                ...AmountsByCurrency::others($commissions, $currency, ['commission_month']),
            ],
        ]);
    }
}
