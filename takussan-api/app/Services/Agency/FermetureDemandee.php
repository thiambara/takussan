<?php

namespace App\Services\Agency;

use App\Models\AccountDeletionRequest;
use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Services\Account\ErasedAgencyAdmin;
use Carbon\CarbonImmutable;

/**
 * TCK-3734 (P318.07 ; ADR-0048, amendement du 2026-12-25, « l'agence qui ferme avec un compte ») — l'instant où une
 * agence encore active fermerait, si un effacement de compte déjà demandé va à son terme. Un rendez-vous posé après lui
 * n'aurait personne : il est refusé comme un créneau indisponible, et RIEN n'en dit la raison, qui apprendrait au
 * public qu'une personne a demandé l'effacement de son compte. La demande annulée, sa ligne disparaît, et le refus avec.
 */
class FermetureDemandee
{
    public function __construct(private readonly ErasedAgencyAdmin $agences) {}

    public function de(?int $agence): ?CarbonImmutable
    {
        if ($agence === null) {
            return null;
        }

        $terme = AccountDeletionRequest::query()
            ->whereNull('executed_at')
            ->where(fn ($q) => $q
                ->whereIn('user_id', AgencyAdminProfile::query()->where('agency_id', $agence)->active()->select('user_id'))
                ->orWhereIn('user_id', Agency::query()->whereKey($agence)->where('status', AgencyStatus::Active)->select('primary_admin_id')))
            ->with('user')
            ->get()
            ->filter(fn (AccountDeletionRequest $demande): bool => $demande->user !== null
                && $this->agences->closing($demande->user)->contains('id', $agence))
            ->map(fn (AccountDeletionRequest $demande) => $demande->terme())
            ->filter()
            ->min();

        return $terme !== null ? CarbonImmutable::instance($terme) : null;
    }
}
