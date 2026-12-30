<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Services\Dashboard\DashboardOwnerService;
use App\Services\Dashboard\PeriodeDuTableauDeBord;
use App\Support\Http\ParametreUnique;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * GET /api/dashboard/owner — landlord portfolio KPIs (TCK-032 P1).
 *
 * TCK-2791 — `period=last_month` : le mois résumé (`current_month` par défaut, liste fermée, 422 sinon),
 * lu après les gardes.
 * TCK-2865 — `period=last_12_months` : les douze mois glissants terminés au mois en cours ; `timeseries.expected` :
 * les loyers attendus de chaque mois, face à `timeseries.cashflow`.
 */
class DashboardOwnerController extends Controller
{
    public function __construct(private readonly DashboardOwnerService $service) {}

    public function show(Request $request): JsonResponse
    {
        $user = $request->user();

        // TCK-2260 (P116.07) — l'admin qui n'est pas bailleur y entre par `reports.view_agency`, comme
        // aux autres chiffres de l'agence ; le bailleur, par son seul profil. Demandée en lecture : une agence suspendue lit encore (TCK-3503).
        abort_unless(
            ($user->agency_id !== null && $user->isOwnerAt((int) $user->agency_id))
                || ($user->agency_id !== null && $user->isAgencyAdminAt((int) $user->agency_id)
                    && $user->canReadAt(Capability::ReportsViewAgency, Agency::query()->find($user->agency_id))),
            403,
        );

        $periode = PeriodeDuTableauDeBord::depuisLaRequete($request);

        $data = $this->service->summary($user, $periode);

        $currency = $data['finance']['currency'];

        $fieldsParam = $request->input('fields.summary');
        if (is_string($fieldsParam) && $fieldsParam !== '') {
            $keep = array_map('trim', explode(',', $fieldsParam));
            $keep[] = 'owner_id';
            $keep[] = 'period';
            $data = array_intersect_key($data, array_flip($keep));
        }

        // TCK-1866 — `include[]=…` est ignoré comme une valeur absente (ADR-0075), et non casté.
        $include = ParametreUnique::chaine($request, 'include') ?? '';
        $includes = array_filter(array_map('trim', explode(',', $include)));

        $payload = ['data' => $data];

        if (in_array('timeseries', $includes, true)) {
            $months = (int) $request->input('months', 12);
            $payload['timeseries'] = $this->service->monthlyTimeseries($user, $months, $currency);
        }

        return $this->json($payload);
    }
}
