<?php

namespace App\Http\Resources\Credits;

use App\Http\Resources\Bases\BaseResource;
use Illuminate\Http\Request;

/** TCK-633 lot F (ADR-0061 §2) — une ligne du journal, jamais réécrite. */
class CreditMovementResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'type' => $this->type?->value,
            'amount' => $this->amount,
            'credit_lot_id' => $this->credit_lot_id,
            'property_boost_id' => $this->property_boost_id,
            'actor_id' => $this->actor_id,
            'reason' => $this->reason,
            // TCK-825 (P24.03) — l'objet d'une dépense ou d'un remboursement de boost : le bien et
            // l'offre. Le genre et la variante, pas la durée : une Vedette prolongée cumule la sienne.
            'boost' => $this->whenLoaded('boost', fn () => $this->boost ? [
                'id' => $this->boost->id,
                'kind' => $this->boost->kind?->value,
                'variant' => $this->boost->variant?->value,
                'property' => $this->boost->property ? ['id' => $this->boost->property->id, 'title' => $this->boost->property->title] : null,
            ] : null),
            // TCK-2525 — l'objet d'une dépense ou d'un remboursement de la mise en avant de l'agence :
            // la ville (nulle : l'annuaire sans ville) et la période.
            'agency_spotlight_id' => $this->agency_spotlight_id,
            'spotlight' => $this->whenLoaded('spotlight', fn () => $this->spotlight ? [
                'id' => $this->spotlight->id,
                'city' => $this->spotlight->city ? ['id' => $this->spotlight->city->id, 'name' => $this->spotlight->city->name] : null,
                'starts_at' => $this->iso($this->spotlight->starts_at),
                'ends_at' => $this->iso($this->spotlight->ends_at),
            ] : null),
            // TCK-3049 — la console seule : le solde de l'agence après ce mouvement (fenêtre SQL du contrôleur), l'auteur
            // nommé et l'origine du lot (le détail d'une expiration).
            'balance_after' => $this->whenHas('balance_after', fn () => (int) $this->balance_after),
            'actor' => $this->whenLoaded('actor', fn () => $this->actor ? ['id' => $this->actor->id, 'name' => $this->actor->nameWithoutContact()] : null),
            'lot' => $this->whenLoaded('lot', fn () => $this->lot ? ['id' => $this->lot->id, 'origin' => $this->lot->origin?->value] : null),
            'created_at' => $this->iso($this->created_at),
        ];
    }
}
