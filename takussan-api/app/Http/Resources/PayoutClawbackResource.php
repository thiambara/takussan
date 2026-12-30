<?php

namespace App\Http\Resources;

use App\Http\Resources\Bases\BaseResource;
use App\Services\Payout\ReprisesEnCours;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;

/** Une ligne de {@see ReprisesEnCours::liste()}. */
class PayoutClawbackResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'landlord_id' => (int) $this->landlord_id,
            'landlord_name' => $this->landlord_name,
            'source_payout_id' => $this->source_payout_id !== null ? (int) $this->source_payout_id : null,
            // `payment` : la pièce ; `late_fee` : la pénalité de retard ; `commission`, `late_fee_commission` : la commission d'une
            // somme que le bailleur a reçue lui-même (P351.01).
            'part' => $this->part,
            'lease_reference' => $this->lease_reference,
            'booking_reference' => $this->booking_reference,
            'property_title' => $this->property_title,
            'refunded_at' => $this->iso(Carbon::parse($this->refunded_at)),
            'amount' => (float) $this->amount,
            'remaining' => (float) $this->remaining,
            'currency' => $this->currency,
            // Un reversement pas encore versé en impute une part : elle ne se solde pas à la main.
            'held_by_payout' => (bool) $this->held_by_payout,
            'abilities' => $this->droits(['settle' => (bool) $this->can_settle]),
        ];
    }
}
