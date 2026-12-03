<?php

namespace App\Services\Agency;

use App\Http\Resources\Bases\BaseResource;
use App\Models\AgencySubscription;
use App\Models\AgencyUpgradeRequest;
use App\Models\Enums\AgencyUpgradeRequestStatus;
use App\Services\Billing\QuotaResolver;
use Illuminate\Support\Collection;

/**
 * TCK-3080 (audit 09, chantiers A et B) — ce qu'une agence attend de Takussan, lu PAR LOT pour la liste des agences
 * et pour la fiche : l'abonnement ouvert (et son plan) et le passage en agence en cours. Un seul endroit, pour que
 * la liste et la fiche ne divergent pas.
 */
final class AgencyAttention
{
    /** « Essai qui finit » : sous 7 jours (filtre `trial_ending`, compte `trial_ending`, rang du tri « attention »). */
    public const TRIAL_ENDING_DAYS = 7;

    /**
     * L'abonnement ouvert de chaque agence, avec la même règle de choix que {@see QuotaResolver::currentSubscription()}
     * (la période la plus récente, puis l'identifiant le plus haut).
     *
     * @param  list<int>  $agencyIds
     * @return Collection<int, AgencySubscription>
     */
    public static function currentSubscriptions(array $agencyIds): Collection
    {
        if ($agencyIds === []) {
            return collect();
        }

        return AgencySubscription::query()
            ->with('plan')
            ->whereIn('agency_id', $agencyIds)
            ->whereNull('ended_at')
            ->orderByDesc('current_period_start')
            ->orderByDesc('id')
            ->get()
            ->unique('agency_id')
            ->keyBy('agency_id');
    }

    /**
     * La plus ancienne demande de passage en cours de chaque agence.
     *
     * @param  list<int>  $agencyIds
     * @return Collection<int, AgencyUpgradeRequest>
     */
    public static function pendingUpgrades(array $agencyIds): Collection
    {
        if ($agencyIds === []) {
            return collect();
        }

        return AgencyUpgradeRequest::query()
            ->whereIn('agency_id', $agencyIds)
            ->where('status', AgencyUpgradeRequestStatus::Pending->value)
            ->orderBy('submitted_at')
            ->orderBy('id')
            ->get(['id', 'agency_id', 'submitted_at'])
            ->unique('agency_id')
            ->keyBy('agency_id');
    }

    /**
     * La clé `plan` de la console : `{code, label, status, trial_ends_at}`, ou `null` sans abonnement ouvert.
     *
     * @return array{code: string|null, label: string|null, status: string|null, trial_ends_at: string|null}|null
     */
    public static function plan(?AgencySubscription $subscription): ?array
    {
        if ($subscription === null) {
            return null;
        }

        return [
            'code' => $subscription->plan?->code,
            'label' => $subscription->plan?->label,
            'status' => $subscription->status?->value,
            'trial_ends_at' => BaseResource::instantOnWire($subscription->trial_ends_at),
        ];
    }
}
