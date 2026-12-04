<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\IndexPaymentSupervisionRequest;
use App\Services\Admin\PaymentSupervisionService;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;

/**
 * TCK-602 — la console « Paiements » : les paiements en échec ou en retard (échéances et acomptes),
 * et les compteurs par fournisseur. La définition de « en échec » vit dans
 * {@see PaymentSupervisionService}, une seule fois.
 */
class PaymentSupervisionController extends Controller
{
    public function __construct(private readonly PaymentSupervisionService $supervision) {}

    public function index(IndexPaymentSupervisionRequest $request): JsonResponse
    {
        $filter = (array) $request->validated('filter', []);
        $to = isset($filter['to']) ? CarbonImmutable::parse($filter['to'])->endOfDay() : CarbonImmutable::now();
        // TCK-3042 — `filter[days]` : les bornes exactes du résumé (`now - N jours`), pour que la table rende le chiffre.
        $from = isset($filter['from'])
            ? CarbonImmutable::parse($filter['from'])->startOfDay()
            : $to->subDays(isset($filter['days']) ? (int) $filter['days'] : 30);

        $filters = [
            'status' => $filter['status'] ?? null,
            'provider' => $filter['provider'] ?? null,
            'agency_id' => isset($filter['agency_id']) ? (int) $filter['agency_id'] : null,
        ];
        $paginator = $this->supervision->list(
            $filters,
            $from,
            $to,
            (int) $request->validated('per_page', 25),
            $request->validated('sort'),
        );

        $rows = collect($paginator->items())->map(fn (object $row): array => [
            'type' => $row->type,
            'reason' => $row->reason,
            'id' => (int) $row->id,
            'reference_number' => $row->reference_number,
            'status' => $row->status,
            'provider' => $row->provider,
            'amount' => $row->amount !== null ? (float) $row->amount : null,
            'currency' => $row->currency,
            'agency_id' => $row->agency_id !== null ? (int) $row->agency_id : null,
            'event_at' => $row->event_at !== null ? $this->instant(CarbonImmutable::parse($row->event_at)) : null,
            'due_date' => $row->due_date !== null ? CarbonImmutable::parse($row->due_date)->toDateString() : null,
            // TCK-3042 — la ligne NOMMÉE : agence, bien, contrepartie (le nom seul), et les jours de retard.
            'agency' => $row->agency_id !== null ? ['id' => (int) $row->agency_id, 'name' => $row->agency_name] : null,
            'property' => $row->property_id !== null ? ['id' => (int) $row->property_id, 'title' => $row->property_title] : null,
            'counterparty' => $row->counterparty_name !== null ? ['name' => $row->counterparty_name] : null,
            'days_late' => $row->days_late !== null ? (int) $row->days_late : null,
        ])->all();

        // TCK-3042 — le total de tout l'ensemble filtré, par devise.
        return $this->paginated($paginator, $rows, ['totals' => $this->supervision->totals($filters, $from, $to)]);
    }

    public function summary(): JsonResponse
    {
        $now = CarbonImmutable::now();

        // TCK-3042 — `data.totals` à côté des fenêtres par fournisseur (inchangées, plus la clé `none`).
        return $this->json(['data' => $this->supervision->summary($now) + ['totals' => $this->supervision->totalsByWindow($now)]]);
    }
}
