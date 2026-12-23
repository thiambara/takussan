<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Base\Controller;
use App\Models\Agency;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use App\Services\Payments\AmountsByCurrency;
use App\Services\Payments\PaymentGatewayService;
use App\Services\Payments\RentMonthStatus;
use App\Services\Payout\PayoutCalculator;
use App\Services\Property\PropertyListScope;
use App\Support\CanonicalPhone;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * TCK-2637 — `GET /api/properties/portfolio-summary` : les comptes des tuiles et des pastilles de
 * la liste des biens en UN appel, au lieu d'une liste `per_page=1` par compte.
 *
 * Même autorisation et même portée que `GET /api/properties` (`PropertyListScope`, puis les
 * filtres de la requête par `Property::buildQuery()` : `filter[user_id]` pour « mes biens »,
 * `include_archived`, etc.). Chaque compte lit le scope que lit le filtre correspondant de la
 * liste, si bien qu'il égale son `meta.total` (AC3) :
 *
 * | clé | filtre de la liste |
 * |---|---|
 * | `total` | — |
 * | `occupied` (préavis compris), `vacant`, `notice` | `filter[occupancy]` |
 * | `for_sale` (TCK-2638 : tout bien qui n'est pas à louer) | `filter[occupancy]=not_rental` |
 * | `rent_late` | `filter[rent_late]=1` |
 * | `online` | `filter[public]=1` (= `filter[listing]=online`) |
 * | `pending_validation`, `drafts`, `offline` (TCK-2638) | `filter[listing]=pending`, `draft`, `offline` |
 * | `sold_or_rented` (TCK-2638) | `filter[status]=sold,rented` |
 * | `archived` (TCK-2638) | `include_archived=1&filter[status]=archived` |
 *
 * TCK-2638 (lot B) — les pastilles du mode Annonces : `online`, `pending_validation`, `drafts` et
 * `offline` sont une partition ({@see Property::scopeListingState()}) dont la somme est `total`.
 * `archived` se compte sous la portée de la liste qu'il ouvre (`include_archived=1`), et non sous celle
 * de la requête : sans `include_archived`, la portée exclut les archivés et le compte vaudrait 0.
 *
 * `occupied`, `vacant` et `notice` ne comptent que les biens à louer ({@see Property::scopeForRent()}) :
 * occupés + vacants + à vendre = tous.
 *
 * `vacant_over_60_days` (vacants dont le dernier bail a pris fin il y a 60 jours ou plus ; un bien
 * jamais loué n'y entre pas), `unverified_phone_on_site` (TCK-3328) et `rent_late_amount` (la somme des `current_month.amount_due` des
 * biens en retard, le calcul de l'historique des paiements, par devise : `currency`, `other_currencies`)
 * n'ont pas de liste correspondante.
 */
class PropertyPortfolioController extends Controller
{
    public const LONG_VACANCY_DAYS = 60;

    public function __construct(private readonly PaymentGatewayService $gateway) {}

    public function summary(Request $request): JsonResponse
    {
        $user = $request->user();
        $scope = Property::buildQuery(PropertyListScope::of($request), $request)->getEloquentBuilder();
        $count = fn (?callable $narrow = null): int => ($narrow === null ? (clone $scope) : $narrow(clone $scope))->reorder()->count();

        $latePayments = RentMonthStatus::lateOfMonth(LeasePayment::query())
            ->whereIn('lease_id', Lease::query()->current()->visibleTo($user)
                ->whereIn('property_id', (clone $scope)->reorder()->select('properties.id'))
                ->select('leases.id'))
            ->with('lease.agency')
            ->get();
        // P268.10 — le reste dû dans la devise de l'agence active ; chaque autre suit dans `other_currencies`.
        $currency = PayoutCalculator::agencyCurrency(Agency::query()->find($user->agency_id) ?? new Agency)->value;
        $late = AmountsByCurrency::byKey(['rent_late_amount' => $latePayments
            ->groupBy(fn (LeasePayment $p): string => $p->currency->value)
            ->map(fn ($payments): float => (float) $payments->sum(fn (LeasePayment $p) => $this->gateway->amountDue($p) ?? 0))
            ->all()]);

        return $this->json(['data' => [
            'total' => $count(),
            'occupied' => $count(fn (Builder $q) => $q->occupancyState('occupied')),
            'vacant' => $count(fn (Builder $q) => $q->occupancyState('vacant')),
            'vacant_over_60_days' => $count(fn (Builder $q) => $q->vacantForAtLeast(self::LONG_VACANCY_DAYS)),
            'notice' => $count(fn (Builder $q) => $q->occupancyState('notice')),
            'for_sale' => $count(fn (Builder $q) => $q->occupancyState('not_rental')),
            'rent_late' => $count(fn (Builder $q) => $q->rentLate($user)),
            'rent_late_amount' => AmountsByCurrency::of($late, $currency, 'rent_late_amount'),
            'currency' => $currency,
            ...AmountsByCurrency::others($late, $currency, ['rent_late_amount']),
            'online' => $count(fn (Builder $q) => $q->public()),
            'unverified_phone_on_site' => $this->unverifiedPhoneOnSite($user, $count),
            // TCK-2638 (lot B) — le mode Annonces.
            'pending_validation' => $count(fn (Builder $q) => $q->listingState('pending')),
            'drafts' => $count(fn (Builder $q) => $q->listingState('draft')),
            'offline' => $count(fn (Builder $q) => $q->listingState('offline')),
            'sold_or_rented' => $count(fn (Builder $q) => $q->whereIn('properties.status', [PropertyStatus::Sold, PropertyStatus::Rented])),
            'archived' => $this->archived($request),
        ]]);
    }

    /**
     * TCK-3328 (P278.06) — les biens en ligne où le numéro NON vérifié de l'appelant est servi quand même, en contact sur
     * place : l'avertissement de la liste ne peut pas y dire qu'il n'est pas affiché. 0 pour un numéro vérifié ou absent.
     *
     * @param  callable(?callable): int  $count
     */
    private function unverifiedPhoneOnSite(User $user, callable $count): int
    {
        if (! is_string($user->phone) || $user->phone === '' || $user->phone_verified_at !== null) {
            return 0;
        }

        return $count(fn (Builder $q) => $q->public()->whereHas('contacts', fn (Builder $c) => $c->served()
            ->whereRaw(CanonicalPhone::sql('property_contacts.phone').' = ?', [CanonicalPhone::fold($user->phone)])));
    }

    /**
     * TCK-2638 (lot B) — les archivés que rend la liste de l'onglet « Archivés » (`include_archived=1`),
     * sous la même portée et les mêmes filtres que la requête.
     */
    private function archived(Request $request): int
    {
        $avecArchives = $request->duplicate(array_merge($request->query(), ['include_archived' => '1']));
        $avecArchives->setUserResolver($request->getUserResolver());
        $avecArchives->setRouteResolver($request->getRouteResolver());

        return Property::buildQuery(PropertyListScope::of($avecArchives), $avecArchives)->getEloquentBuilder()
            ->where('properties.status', PropertyStatus::Archived)->reorder()->count();
    }
}
