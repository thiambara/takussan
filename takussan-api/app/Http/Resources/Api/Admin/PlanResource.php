<?php

namespace App\Http\Resources\Api\Admin;

use App\Http\Resources\Bases\BaseResource;
use Illuminate\Http\Request;

class PlanResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'code' => $this->code,
            'label' => $this->label,
            'description' => $this->description,
            'monthly_price_xof' => (float) $this->monthly_price_xof,
            'platform_fee_pct' => (float) $this->platform_fee_pct,
            'platform_fee_cap_xof' => $this->platform_fee_cap_xof !== null ? (float) $this->platform_fee_cap_xof : null,
            'trial_days' => (int) $this->trial_days,
            'limits' => $this->limits ?? [],
            'is_active' => (bool) $this->is_active,
            'sort_order' => (int) $this->sort_order,
            // TCK-3045 — l'impact d'une modification : posés par `PlanController` seul (sous-requêtes
            // agrégées), absents quand le plan est inclus ailleurs (`include=plan` d'un abonnement).
            $this->mergeWhen($this->aAgregats(), fn () => [
                'agencies_count' => (int) $this->agencies_count,
                'trialing_count' => (int) $this->trialing_count,
                'past_due_count' => (int) $this->past_due_count,
                'fee_override_count' => (int) $this->fee_override_count,
                'monthly_revenue' => (string) ($this->monthly_revenue ?? '0.00'),
            ]),
            'created_at' => $this->iso($this->created_at),
            'updated_at' => $this->iso($this->updated_at),
        ];
    }

    private function aAgregats(): bool
    {
        return array_key_exists('agencies_count', $this->resource->getAttributes());
    }
}
