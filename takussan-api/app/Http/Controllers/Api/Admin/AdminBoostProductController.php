<?php

namespace App\Http\Controllers\Api\Admin;

use App\Http\Controllers\Base\Controller;
use App\Http\Requests\Api\Admin\StoreBoostProductRequest;
use App\Http\Requests\Api\Admin\UpdateBoostProductRequest;
use App\Http\Resources\Credits\BoostProductResource;
use App\Models\BoostProduct;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

/** TCK-633 lot F (ADR-0061 §4) — le catalogue, réglé sans redéploiement ; chaque écriture journalisée. */
class AdminBoostProductController extends Controller
{
    /**
     * TCK-3048 (audit 10, chantier F) — par offre, `sold_this_month` (boosts NON offerts créés ce mois civil, heure de
     * Dakar = UTC) et `credits_this_month` (crédits prélevés ce mois pour les boosts de l'offre, remboursements du
     * mois déduits). Une prolongation de Vedette s'écrit sur la ligne du boost d'origine : elle compte ses crédits à
     * l'offre de ce boost, et n'est pas une vente de plus.
     */
    public function index(): JsonResponse
    {
        $products = BoostProduct::query()->orderBy('sort_order')->orderBy('id')->get();
        $debutDuMois = now()->startOfMonth();

        $ventes = DB::table('property_boosts')
            ->where('offered', false)
            ->where('created_at', '>=', $debutDuMois)
            ->whereNotNull('boost_product_id')
            ->groupBy('boost_product_id')
            ->selectRaw('boost_product_id AS produit, COUNT(*) AS n')
            ->pluck('n', 'produit');
        $credits = DB::table('credit_movements')
            ->join('property_boosts', 'property_boosts.id', '=', 'credit_movements.property_boost_id')
            ->whereIn('credit_movements.type', ['spend', 'refund'])
            ->where('credit_movements.created_at', '>=', $debutDuMois)
            ->whereNotNull('property_boosts.boost_product_id')
            ->groupBy('property_boosts.boost_product_id')
            ->selectRaw('property_boosts.boost_product_id AS produit, -SUM(credit_movements.amount) AS n')
            ->pluck('n', 'produit');

        $data = $products->map(fn (BoostProduct $p) => BoostProductResource::make($p)->resolve() + [
            'sold_this_month' => (int) ($ventes[$p->id] ?? 0),
            'credits_this_month' => (int) ($credits[$p->id] ?? 0),
        ])->all();

        return $this->json(['data' => $data]);
    }

    public function store(StoreBoostProductRequest $request): JsonResponse
    {
        $product = BoostProduct::query()->create($request->validated() + ['is_active' => true, 'sort_order' => 100]);

        activity('Boost')
            ->performedOn($product)
            ->causedBy($request->user())
            ->withProperties(['product' => BoostProductResource::make($product)->resolve()])
            ->event('super_admin_boost_product_created')
            ->log('Offre de mise en avant créée');

        return $this->json(['data' => BoostProductResource::make($product)->resolve()], 201);
    }

    public function update(UpdateBoostProductRequest $request, BoostProduct $boostProduct): JsonResponse
    {
        $before = BoostProductResource::make($boostProduct)->resolve();
        $boostProduct->update($request->validated());

        activity('Boost')
            ->performedOn($boostProduct)
            ->causedBy($request->user())
            ->withProperties(['before' => $before, 'after' => BoostProductResource::make($boostProduct)->resolve()])
            ->event('super_admin_boost_product_updated')
            ->log('Offre de mise en avant modifiée');

        return $this->json(['data' => BoostProductResource::make($boostProduct)->resolve()]);
    }
}
