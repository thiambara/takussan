<?php

namespace App\Policies;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\User;
use App\Services\Membership\MembershipCapabilityResolver;

/**
 * TCK-633 lot F (ADR-0061 §1) — lire le portefeuille d'un espace : son PERSONNEL, qui peut y dépenser (TCK-3715 : un
 * bailleur qui tient `boost.spend` met en avant son bien, {@see PropertyBoostPolicy::create()}, sans lire le solde). Demandée en lecture : une agence
 * suspendue lit encore ses crédits (TCK-3503, ADR-0048).
 */
class CreditLotPolicy
{
    public function viewAny(User $user, Agency $agency): bool
    {
        return $user->canReadAt(Capability::BoostSpend, $agency)
            && ($user->agitEnConsole() || app(MembershipCapabilityResolver::class)->isStaffAt($user, (int) $agency->getKey()));
    }
}
