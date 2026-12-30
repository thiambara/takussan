<?php

namespace App\Http\Controllers\Api\Credits;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Credits\StorePropertyBoostRequest;
use App\Http\Resources\Credits\PropertyBoostResource;
use App\Models\BoostProduct;
use App\Models\CreditLot;
use App\Models\Property;
use App\Models\PropertyBoost;
use App\Services\Boost\BoostPurchaseService;
use App\Services\Credits\CreditLedger;
use App\Services\Lease\BauxEnCours;
use App\Services\Property\LoueEncoreEnLigne;
use App\Support\Security\DroitsSousSuspension;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;

/** TCK-633 lot F (ADR-0061 §5) — les boosts d'un bien, et l'achat d'un boost. */
class PropertyBoostController extends Controller
{
    public function index(Property $property, BoostPurchaseService $purchases): JsonResponse
    {
        $this->authorize('viewAny', [PropertyBoost::class, $property]);

        $boosts = PropertyBoost::query()
            ->where('property_id', $property->getKey())
            ->orderByDesc('starts_at')
            ->orderByDesc('id')
            ->limit(50)
            ->get();

        // TCK-824 (P24.02) — le dialogue d'achat dit le délai de Remontée AVANT la confirmation.
        return $this->json([
            'data' => PropertyBoostResource::collection($boosts)->resolve(),
            'bump_available_at' => $this->instant($purchases->bumpAvailableAt($property)),
            'ongoing_lease' => $this->bailEnVigueur($property),
        ]);
    }

    /**
     * TCK-3608 (P300.04, ADR-0061 § 8) — le bail qui tient un bien encore en ligne : l'écran d'achat le dit et propose de
     * passer le bien « Loué », sans rien refuser. `can_mark_rented` est le droit que juge le changement de statut,
     * fermé sous une suspension de l'agence (TCK-3617).
     *
     * @return array{ends_on: ?string, can_mark_rented: bool}|null
     */
    private function bailEnVigueur(Property $property): ?array
    {
        if (LoueEncoreEnLigne::parmi([(int) $property->getKey()]) === []) {
            return null;
        }
        $bail = BauxEnCours::enVigueur()->where('property_id', $property->getKey())->orderBy('start_date')->orderBy('id')->first();

        return $bail === null ? null : [
            'ends_on' => BauxEnCours::finEffective($bail)?->toDateString(),
            'can_mark_rented' => app(DroitsSousSuspension::class)->rendu($property, Gate::allows('update', $property)),
        ];
    }

    public function store(StorePropertyBoostRequest $request, Property $property, BoostPurchaseService $purchases, CreditLedger $ledger): JsonResponse
    {
        $product = BoostProduct::query()->findOrFail($request->integer('product_id'));
        $achat = $purchases->purchaseOnce($property, $product, $request->user(), $request->idempotencyKey());

        // TCK-822 : un rejeu par la même clé rend 200 et le boost déjà écrit, sans second débit.
        return $this->json([
            'data' => PropertyBoostResource::make($achat->boost->fresh())->resolve(),
            // TCK-3715 — le solde est au personnel : `null` pour un bailleur qui met en avant son bien.
            'balance' => Gate::allows('viewAny', [CreditLot::class, $property->agency]) ? $ledger->balance((int) $property->agency_id) : null,
        ], $achat->replayed ? 200 : 201);
    }
}
