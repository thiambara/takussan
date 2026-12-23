<?php

namespace App\Http\Resources\Api\Admin;

use App\Http\Resources\Bases\BaseResource;
use App\Services\Billing\QuotaResolver;
use Illuminate\Http\Request;

/**
 * TCK-3045 — une ligne de la liste transverse des abonnements : qui paie quoi. `monthly_amount` est
 * le prix du plan (chaîne décimale) ; `fee_pct_effective` la commission qui s'applique, dérogation
 * comprise ({@see QuotaResolver::effectivePlatformFeePct()}).
 */
class AgencySubscriptionRowResource extends BaseResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'agency' => [
                'id' => $this->agency_id,
                'name' => $this->agency?->name,
            ],
            'plan' => [
                'id' => $this->plan_id,
                'code' => $this->plan?->code,
                'label' => $this->plan?->label,
            ],
            'status' => $this->status?->value,
            // Aucune colonne de début : l'abonnement commence à sa création (`assign`).
            'started_at' => $this->iso($this->created_at),
            'trial_ends_at' => $this->iso($this->trial_ends_at),
            'current_period_end' => $this->iso($this->current_period_end),
            // `decimal:2` : la chaîne de la base, jamais un flottant.
            'monthly_amount' => (string) ($this->plan?->monthly_price_xof ?? '0.00'),
            'currency' => 'XOF',
            'fee_pct_effective' => app(QuotaResolver::class)->effectivePlatformFeePct($this->resource),
        ];
    }
}
