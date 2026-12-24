<?php

namespace App\Services\Payout;

use App\Models\Agency;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Payout;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Services\Membership\MembershipCapabilityResolver;
use Illuminate\Support\Collection;

/**
 * TCK-594 (ADR-0039 §4) — les membres ACTIFS d'une agence qui détiennent une capacité.
 *
 * Sert deux règles : le seuil d'approbation ne s'active qu'avec deux approbateurs, et un reversement
 * en attente notifie ses approbateurs possibles. P273.02 (TCK-3343 ; amendement du 2026-12-23) — un
 * approbateur est qui peut VRAIMENT approuver, {@see self::APPROUVER}, la règle de
 * `PayoutPolicy::approve` : `payouts.approve` seule n'ouvre pas la fiche. Un membre se
 * lit comme le personnel d'ADR-0031 : profil d'agent ou d'admin actif, ou délégation active de ces
 * rôles ; la capacité, par le résolveur — un rôle personnalisé qui la retire retire le membre.
 * P293.01 (TCK-3449) — un compte bloqué ou supprimé garde ses profils mais n'ouvre plus de session
 * ({@see User::canOpenSession}) : il ne compte pas.
 */
final class PayoutApprovers
{
    /** Les capacités qu'il faut toutes tenir pour approuver un reversement. */
    public const APPROUVER = [Capability::PayoutsApprove, Capability::PayoutsCreate];

    public function __construct(private readonly MembershipCapabilityResolver $resolver) {}

    /**
     * Les détenteurs de TOUTES les capacités nommées ; sans argument, les approbateurs.
     *
     * @return Collection<int, User>
     */
    public function holders(Agency $agency, Capability ...$capabilities): Collection
    {
        $capabilities = $capabilities === [] ? self::APPROUVER : $capabilities;

        $ids = collect();
        foreach ([AgencyRoleBaseType::Agent, AgencyRoleBaseType::AgencyAdmin] as $type) {
            $class = $type->profileClass();
            if ($class !== null) {
                $ids = $ids->merge($class::query()->where('agency_id', $agency->id)->active()->pluck('user_id'));
            }
        }

        $ids = $ids->merge(RoleDelegation::query()
            ->where('agency_id', $agency->id)
            ->whereIn('role', [AgencyRoleBaseType::Agent->value, AgencyRoleBaseType::AgencyAdmin->value])
            ->enVigueur()
            ->pluck('user_id'));

        return User::query()
            ->whereIn('id', $ids->unique()->values())
            ->get()
            ->filter(fn (User $user): bool => $user->canOpenSession() && collect($capabilities)
                ->every(fn (Capability $capability): bool => $this->resolver->allows($user, $capability, $agency)))
            ->values();
    }

    /**
     * P293.04 (TCK-3469, amendement du 2026-12-24) — les approbateurs qui le sont en propre, sans délégation : ceux
     * qui comptent pour ACTIVER le seuil. Approuver et confirmer passent par {@see self::holders()}.
     *
     * @return Collection<int, User>
     */
    public function permanentHolders(Agency $agency): Collection
    {
        return $this->holders($agency)
            ->filter(fn (User $user): bool => collect(self::APPROUVER)
                ->every(fn (Capability $capability): bool => $this->resolver->allowsDirectly($user, $capability, $agency)))
            ->values();
    }

    /**
     * P293.02, P293.03 (TCK-3451) — qui peut approuver CE reversement aujourd'hui : les approbateurs de l'agence,
     * ou les détenteurs des capacités nommées, moins son préparateur et son bénéficiaire (ADR-0039 § 4).
     *
     * @return Collection<int, User>
     */
    public function othersFor(Payout $payout, Agency $agency, Capability ...$capabilities): Collection
    {
        $excluded = array_filter([(int) $payout->issued_by_id, $payout->beneficiaryUserId()]);

        return $this->holders($agency, ...$capabilities)
            ->reject(fn (User $user): bool => in_array((int) $user->id, $excluded, true))
            ->values();
    }
}
