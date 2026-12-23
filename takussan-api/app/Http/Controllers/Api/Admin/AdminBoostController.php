<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\CancelBoostRequest;
use App\Http\Requests\Api\Admin\OfferBoostRequest;
use App\Http\Resources\Credits\PropertyBoostResource;
use App\Models\Agency;
use App\Models\BoostProduct;
use App\Models\Enums\BoostKind;
use App\Models\Enums\BoostStatus;
use App\Models\Property;
use App\Models\PropertyBoost;
use App\Services\Boost\BoostLifecycle;
use App\Services\Boost\BoostPurchaseService;
use App\Support\CaseInsensitive;
use App\Support\Http\ParametreUnique;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/** TCK-633 lot F (ADR-0061 §5, AC16) — les boosts du parc : lecture, annulation, Vedette offerte. */
class AdminBoostController extends Controller
{
    /**
     * TCK-3048 (audit 10, chantier F) — `filter[status]=live` (actives et en pause, le défaut de la console),
     * `filter[search]` (titre ou référence du bien, nom de l'agence, `CaseInsensitive`) ; `meta.counts` (actives,
     * en pause — tout le parc, jamais le filtre) et `meta.credits_spent_this_month` (mois civil, heure de Dakar =
     * UTC, remboursements déduits) ; par boost vivant, `refundable_days` et `refundable_credits` — ce que
     * l'annulation avec remboursement rendrait, lu sur {@see BoostLifecycle::refundableCredits()} (par tranche).
     */
    public function index(Request $request, BoostLifecycle $lifecycle): JsonResponse
    {
        $filtres = (array) $request->input('filter', []);
        // TCK-1866 — une valeur en liste est ignorée comme une valeur absente (ADR-0075), et non castée.
        $chaine = fn (string $cle): string => ParametreUnique::valeur($filtres[$cle] ?? null) ?? '';
        $recherche = trim($chaine('search'));
        $paginator = PropertyBoost::query()
            ->with(['property:id,title,slug,reference_number', 'agency:id,name', 'tranches'])
            ->when($chaine('status') === 'live', fn ($q) => $q->whereIn('status', BoostStatus::live()))
            ->when(BoostStatus::tryFrom($chaine('status')), fn ($q, BoostStatus $s) => $q->where('status', $s))
            ->when(BoostKind::tryFrom($chaine('kind')), fn ($q, BoostKind $k) => $q->where('kind', $k))
            ->when(ctype_digit($chaine('agency_id')), fn ($q) => $q->where('agency_id', (int) $filtres['agency_id']))
            ->when($recherche !== '', function ($q) use ($recherche): void {
                $motif = '%'.addcslashes(CaseInsensitive::fold($recherche), '\\%_').'%';
                $q->where(fn ($w) => $w
                    ->whereIn('property_id', Property::withTrashed()->select('id')->where(fn ($p) => $p
                        ->whereRaw(CaseInsensitive::sql('title').' like ?', [$motif])
                        ->orWhereRaw(CaseInsensitive::sql('reference_number').' like ?', [$motif])))
                    ->orWhereIn('agency_id', Agency::query()->select('id')->whereRaw(CaseInsensitive::sql('name').' like ?', [$motif])));
            })
            ->orderByDesc('starts_at')
            ->orderByDesc('id')
            ->paginate(min(100, max(1, (int) $request->input('per_page', 25))));

        $lignes = collect($paginator->items())->map(function (PropertyBoost $boost) use ($lifecycle): array {
            $ligne = PropertyBoostResource::make($boost)->resolve();
            $vivant = in_array($boost->status, BoostStatus::live(), true);
            $secondes = match ($boost->status) {
                BoostStatus::Active => max(0, ($boost->ends_at?->getTimestamp() ?? 0) - now()->getTimestamp()),
                BoostStatus::Paused => (int) $boost->remaining_seconds,
                default => 0,
            };

            return $ligne + [
                'property_reference' => $boost->property?->reference_number,
                'refundable_days' => $vivant ? min(intdiv($secondes, 86400), (int) $boost->duration_days) : null,
                'refundable_credits' => $vivant ? $lifecycle->refundableCredits($boost) : null,
            ];
        })->all();

        $comptes = PropertyBoost::query()
            ->selectRaw('COUNT(*) FILTER (WHERE status = ?) AS active, COUNT(*) FILTER (WHERE status = ?) AS paused', [BoostStatus::Active->value, BoostStatus::Paused->value])
            ->first();
        $debutDuMois = now()->startOfMonth();
        $depense = (int) DB::table('credit_movements')
            ->whereNotNull('property_boost_id')
            ->whereIn('type', ['spend', 'refund'])
            ->where('created_at', '>=', $debutDuMois)
            ->sum(DB::raw('-amount'));

        return $this->paginated($paginator, $lignes, [
            'counts' => ['active' => (int) ($comptes->active ?? 0), 'paused' => (int) ($comptes->paused ?? 0)],
            'credits_spent_this_month' => $depense,
        ]);
    }

    public function cancel(CancelBoostRequest $request, PropertyBoost $boost, BoostLifecycle $lifecycle): JsonResponse
    {
        $reason = (string) $request->validated('reason');
        $refund = $request->boolean('refund');
        $result = $lifecycle->cancel($boost, $refund, $request->user(), $reason);

        activity('Boost')
            ->performedOn($result)
            ->causedBy($request->user())
            ->withProperties(['boost_id' => $result->id, 'refund' => $refund, 'refunded_credits' => $result->refunded_credits, 'reason' => $reason])
            ->event('super_admin_boost_cancelled')
            ->log('Mise en avant annulée');

        return $this->json(['data' => PropertyBoostResource::make($result)->resolve()]);
    }

    public function offer(OfferBoostRequest $request, Property $property, BoostPurchaseService $purchases): JsonResponse
    {
        $product = BoostProduct::query()->findOrFail($request->integer('product_id'));
        $reason = (string) $request->validated('reason');
        $boost = $purchases->offerFeatured($property, $product, $request->user(), $reason);

        activity('Boost')
            ->performedOn($boost)
            ->causedBy($request->user())
            ->withProperties(['boost_id' => $boost->id, 'property_id' => $property->id, 'duration_days' => $product->duration_days, 'reason' => $reason])
            ->event('super_admin_boost_offered')
            ->log('Vedette offerte');

        return $this->json(['data' => PropertyBoostResource::make($boost->fresh())->resolve()], 201);
    }
}
