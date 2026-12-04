<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\AdjustCreditWalletRequest;
use App\Http\Resources\Credits\CreditLotResource;
use App\Http\Resources\Credits\CreditMovementResource;
use App\Http\Resources\Credits\CreditWalletResource;
use App\Models\Agency;
use App\Models\CreditLot;
use App\Models\CreditMovement;
use App\Models\Enums\CreditMovementType;
use App\Services\Boost\BoostSettings;
use App\Services\Credits\CreditLedger;
use App\Services\Credits\InsufficientCredits;
use App\Sorts\CollatedNameSort;
use App\Support\CaseInsensitive;
use App\Support\Http\ParametreUnique;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/** TCK-633 lot F (ADR-0061 §1, §2) — les portefeuilles des espaces, et leurs ajustements motivés. */
class AdminCreditWalletController extends Controller
{
    /** TCK-3049 — les tris de la liste, en liste blanche : le nom (défaut), le solde décroissant, l'expiration la plus proche. */
    private const TRIS = ['name', '-balance', 'next_expiry'];

    public function index(Request $request): JsonResponse
    {
        // P216.01 (TCK-2120) — `search[]=…` vaut une recherche absente (TCK-1407), et n'est plus casté.
        $search = trim(ParametreUnique::chaine($request, 'search') ?? '');
        // TCK-3049 — `sort` en liste blanche ; une valeur inconnue (ou une liste) est refusée par son code.
        $tri = $request->has('sort') ? ParametreUnique::chaine($request, 'sort') : 'name';
        if (! in_array($tri, self::TRIS, true)) {
            throw ValidationException::withMessages(['sort' => __('validation.in', ['attribute' => 'sort'])]);
        }

        // TCK-3049 — le solde et la prochaine expiration se joignent AVANT la pagination : on trie dessus.
        $soldes = CreditLot::query()
            ->spendable()
            ->groupBy('agency_id')
            ->select('agency_id', DB::raw('SUM(remaining_amount) AS balance'), DB::raw('MIN(expires_at) AS next_expiry_at'));
        $requete = Agency::query()
            ->select('agencies.*', DB::raw('COALESCE(soldes.balance, 0) AS credit_balance'), 'soldes.next_expiry_at AS credit_next_expiry_at')
            ->leftJoinSub($soldes, 'soldes', 'soldes.agency_id', '=', 'agencies.id')
            ->whereIn('agencies.id', CreditLot::query()->select('agency_id'))
            ->when($search !== '', fn ($q) => $q->whereRaw(CaseInsensitive::sql('agencies.name').' LIKE ?', ['%'.CaseInsensitive::fold($search).'%']));
        match ($tri) {
            '-balance' => $requete->orderByRaw('COALESCE(soldes.balance, 0) DESC'),
            'next_expiry' => $requete->orderByRaw('soldes.next_expiry_at ASC NULLS LAST'),
            default => null,
        };
        // TCK-1138 (P87.05) — `name` en `COLLATE "und-x-icu"` (ADR-0025), `id` en départage.
        $paginator = $requete
            ->tap(fn ($q) => (new CollatedNameSort)($q, false, 'agencies.name'))
            ->orderBy('agencies.id')
            ->paginate(min(100, max(1, (int) $request->input('per_page', 25))));

        $agencies = collect($paginator->items());
        $derniers = $this->derniersMouvements($agencies->pluck('id')->all());
        $agencies->each(fn (Agency $agency) => $agency->setAttribute('credit_last_movement', $derniers[$agency->id] ?? null));

        return $this->paginated($paginator, CreditWalletResource::collection($agencies)->resolve(), ['totals' => $this->totaux()]);
    }

    /**
     * TCK-3049 — les chiffres de tête, sur TOUS les portefeuilles (ni la page, ni la recherche) : les crédits dépensables
     * en circulation, les agences qui en ont, et la prochaine échéance — le jour, et ce qui expire ce jour-là.
     *
     * @return array{in_circulation: int, agencies_with_balance: int, next_expiry: array{date: string, credits: int}|null}
     */
    private function totaux(): array
    {
        $circulation = CreditLot::query()->spendable()
            ->selectRaw('COALESCE(SUM(remaining_amount), 0) AS total, COUNT(DISTINCT agency_id) AS agences, MIN(expires_at) AS prochaine')
            ->toBase()
            ->first();
        $prochaine = null;
        if ($circulation?->prochaine !== null) {
            $jour = Carbon::parse($circulation->prochaine)->toDateString();
            $prochaine = [
                'date' => $jour,
                'credits' => (int) CreditLot::query()->spendable()->whereDate('expires_at', $jour)->sum('remaining_amount'),
            ];
        }

        return [
            'in_circulation' => (int) ($circulation->total ?? 0),
            'agencies_with_balance' => (int) ($circulation->agences ?? 0),
            'next_expiry' => $prochaine,
        ];
    }

    /**
     * TCK-3049 — le dernier mouvement de chaque agence de la page. Une dépense ou une expiration écrit une ligne PAR LOT
     * touché, dans la même seconde : l'opération est la somme des lignes de même type, même objet et même instant
     * que la plus récente — « −35 » pour une Vedette payée sur deux lots, jamais le seul fragment de la dernière ligne.
     *
     * @param  list<int>  $agencyIds
     * @return array<int, array{at: \DateTimeInterface|null, kind: string, credits: int}>
     */
    private function derniersMouvements(array $agencyIds): array
    {
        if ($agencyIds === []) {
            return [];
        }
        $dernieres = CreditMovement::query()
            ->whereIn('agency_id', $agencyIds)
            ->selectRaw('DISTINCT ON (agency_id) agency_id, type, created_at, property_boost_id, agency_spotlight_id')
            ->orderBy('agency_id')
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();

        $sortie = [];
        foreach ($dernieres as $derniere) {
            $credits = CreditMovement::query()
                ->where('agency_id', $derniere->agency_id)
                ->where('type', $derniere->type)
                ->where('created_at', $derniere->created_at)
                ->when($derniere->property_boost_id, fn ($q, $id) => $q->where('property_boost_id', $id), fn ($q) => $q->whereNull('property_boost_id'))
                ->when($derniere->agency_spotlight_id, fn ($q, $id) => $q->where('agency_spotlight_id', $id), fn ($q) => $q->whereNull('agency_spotlight_id'))
                ->sum('amount');
            $sortie[(int) $derniere->agency_id] = [
                'at' => $derniere->created_at,
                'kind' => $derniere->type->value,
                'credits' => (int) $credits,
            ];
        }

        return $sortie;
    }

    public function show(Request $request, Agency $agency, CreditLedger $ledger): JsonResponse
    {
        // TCK-3049 — l'état de chaque lot (`active` | `consumed` | `expired`) et les crédits perdus à l'expiration : le
        // mouvement `expire` après le balayage de la nuit, le reste d'un lot échu avant. Le vocabulaire de l'historique
        // de l'agence (`CreditLot::stateSql()`, `spent`) n'est pas touché.
        $maintenant = now();
        $expire = CreditMovementType::Expire->value;
        $lots = CreditLot::query()
            ->where('agency_id', $agency->getKey())
            ->select('credit_lots.*')
            ->selectRaw(
                "CASE WHEN credit_lots.remaining_amount > 0 AND (credit_lots.expires_at IS NULL OR credit_lots.expires_at > ?) THEN 'active'
                    WHEN credit_lots.remaining_amount > 0 OR EXISTS (SELECT 1 FROM credit_movements m WHERE m.credit_lot_id = credit_lots.id AND m.type = ?)
                    THEN 'expired' ELSE 'consumed' END AS state",
                [$maintenant, $expire],
            )
            ->selectRaw(
                'COALESCE((SELECT -SUM(m.amount) FROM credit_movements m WHERE m.credit_lot_id = credit_lots.id AND m.type = ?), 0)
                    + CASE WHEN credit_lots.remaining_amount > 0 AND credit_lots.expires_at <= ? THEN credit_lots.remaining_amount ELSE 0 END AS expired_credits',
                [$expire, $maintenant],
            )
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->get();
        // TCK-3049 — `balance_after` : la somme glissante des mouvements de l'agence, en SQL par fenêtre, calculée sur
        // TOUT le journal avant la pagination (la fenêtre s'évalue avant `LIMIT`).
        $movements = CreditMovement::query()
            ->where('agency_id', $agency->getKey())
            ->select('credit_movements.*')
            ->selectRaw('SUM(amount) OVER (ORDER BY created_at, id) AS balance_after')
            ->with(['boost.property:id,title', 'spotlight.city:id,name', 'actor:id,first_name,last_name,username', 'lot:id,origin'])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate(min(100, max(1, (int) $request->input('per_page', 25))));

        return $this->json([
            'data' => [
                'agency' => ['id' => $agency->id, 'name' => $agency->name, 'status' => $agency->status?->value],
                'balance' => $ledger->balance($agency),
                'lots' => CreditLotResource::collection($lots)->resolve(),
            ],
            'movements' => CreditMovementResource::collection($movements->items())->resolve(),
            'meta' => $this->paginationMeta($movements),
        ]);
    }

    public function adjust(AdjustCreditWalletRequest $request, Agency $agency, CreditLedger $ledger, BoostSettings $settings): JsonResponse
    {
        $amount = $request->integer('amount');
        $reason = (string) $request->validated('reason');

        try {
            // Un crédit manuel suit la validité de l'offre de bienvenue (écart E6).
            $lot = $ledger->adminAdjust($agency, $amount, $request->user(), $reason, $settings->welcomeValidityDays());
        } catch (InsufficientCredits $e) {
            abort_code(422, 'credits.insufficient', ['missing' => $e->missing(), 'balance' => $e->balance]);
        }

        activity('Credits')
            ->performedOn($agency)
            ->causedBy($request->user())
            ->withProperties(['agency_id' => $agency->id, 'amount' => $amount, 'reason' => $reason, 'lot_id' => $lot?->id])
            ->event('super_admin_credits_adjusted')
            ->log('Portefeuille de crédits ajusté');

        return $this->json(['data' => [
            'balance' => $ledger->balance($agency),
            'lot' => $lot ? CreditLotResource::make($lot)->resolve() : null,
        ]]);
    }
}
