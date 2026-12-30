<?php

namespace App\Services\Payout;

use App\Models\Agency;
use App\Models\Enums\AgencyKind;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * P335.02 (TCK-3977 ; ADR-0039, amendement du 2026-12-26) — les agences qui paient un titulaire, donc celles dont il
 * attend la vérification de ses destinations : un profil de bailleur actif, ou une collaboration de prestataire active.
 *
 * L'espace `individual` dont il est le bailleur n'en est pas une : son argent sort par la chaîne plateforme (§ 4), et
 * personne n'y vérifierait sa destination, puisque lui-même ne le peut pas (§ 6).
 *
 * ⚠ C'est ce que le titulaire LIT. Le droit de payer reste celui de `PayoutService` et de `PayoutMethodPolicy`.
 */
final class AgencesPayeuses
{
    /** @return Collection<int, Agency> `id` et `name`, par nom */
    public static function de(User $titulaire): Collection
    {
        return Agency::query()
            ->where(fn (Builder $q) => $q
                ->where(fn (Builder $bailleur) => $bailleur
                    ->where('kind', '!=', AgencyKind::Individual->value)
                    ->whereIn('id', OwnerProfile::query()->active()->where('user_id', $titulaire->id)->select('agency_id')))
                ->orWhereIn('id', ServiceProviderAgencyCollaboration::query()->active()
                    ->whereHas('serviceProviderProfile', fn (Builder $profil) => $profil->where('user_id', $titulaire->id))
                    ->select('agency_id')))
            ->orderBy('name')
            ->orderBy('id')
            ->get(['id', 'name']);
    }
}
