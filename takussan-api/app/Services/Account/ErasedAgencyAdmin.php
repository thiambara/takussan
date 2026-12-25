<?php

namespace App\Services\Account;

use App\Models\Agency;
use App\Models\Enums\AgencyKind;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\AgencyStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Membership\MembresJoignables;
use Illuminate\Support\Collection;

/**
 * TCK-2166 (P204.02, décision du porteur du 2026-10-24) — l'agence dont le compte effacé est un
 * administrateur actif ou l'administrateur principal (`primary_admin_id`) :
 *
 *  - espace `individual`, ou agence sans autre personnel actif (administrateur ou agent), qu'il y reste
 *    ou non des bailleurs : l'agence passe `inactive` à l'exécution, depuis `active` seulement. Promouvoir
 *    un bailleur lui donnerait l'agence entière : le geste ne s'impose pas au compte qui part (P313.06,
 *    TCK-3661 ; ADR-0048, amendement du 2026-10-24, point 1) ;
 *  - un autre administrateur joignable ({@see MembresJoignables}, TCK-3723) : `primary_admin_id` passe au
 *    plus ancien à l'exécution, si c'était le compte effacé ;
 *  - du personnel actif, mais aucun autre administrateur joignable : une OBLIGATION, qui retient la demande
 *    comme le retrait retient `cannot_remove_last_admin`. Le compte la lève en promouvant un membre.
 */
class ErasedAgencyAdmin
{
    public const DEACTIVATE = 'deactivate';

    public const TRANSFER = 'transfer';

    public const SUCCESSION = 'succession';

    /**
     * @return Collection<int, array{agency: Agency, outcome: string, successor: ?int}>
     */
    public function plan(User $user): Collection
    {
        $adminAgencyIds = AgencyAdminProfile::query()->where('user_id', $user->id)->active()->pluck('agency_id');

        return Agency::query()
            ->where(fn ($q) => $q->whereIn('id', $adminAgencyIds)->orWhere('primary_admin_id', $user->id))
            ->orderBy('id')
            ->get()
            ->map(function (Agency $agency) use ($user): ?array {
                $isPrimary = (int) $agency->primary_admin_id === (int) $user->id;
                $otherAdmin = MembresJoignables::profils(AgencyRoleBaseType::AgencyAdmin, (int) $agency->id)
                    ->where('user_id', '!=', $user->id)
                    ->orderBy('id')
                    ->value('user_id');

                if ($agency->kind === AgencyKind::Individual || ! $this->hasOtherStaff($agency, $user)) {
                    return ['agency' => $agency, 'outcome' => self::DEACTIVATE, 'successor' => null];
                }
                if ($otherAdmin !== null) {
                    return $isPrimary
                        ? ['agency' => $agency, 'outcome' => self::TRANSFER, 'successor' => (int) $otherAdmin]
                        : null;
                }

                return ['agency' => $agency, 'outcome' => self::SUCCESSION, 'successor' => null];
            })
            ->filter()
            ->values();
    }

    /** @return Collection<int, Agency> les agences qui retiennent l'effacement */
    public function successionsDue(User $user): Collection
    {
        return $this->plan($user)->where('outcome', self::SUCCESSION)->pluck('agency')->values();
    }

    /**
     * P318.05 (TCK-3680) — les agences que l'effacement ferait passer `inactive`, à dire AVANT la demande.
     * Une succession n'y est pas : elle retient la demande, donc rien ne ferme tant qu'elle est due.
     *
     * @return Collection<int, Agency>
     */
    public function closing(User $user): Collection
    {
        return $this->plan($user)->where('outcome', self::DEACTIVATE)->pluck('agency')
            ->filter(fn (Agency $agency) => $this->canDeactivate($agency))->values();
    }

    /**
     * À l'exécution, AVANT la fin des profils du compte. Une succession encore due à cette date
     * (l'autre admin parti pendant le délai de grâce) ne retarde pas l'effacement : l'agence, sans plus
     * aucun administrateur, passe `inactive` (P313.04, TCK-3659 ; ADR-0048, même amendement, point 4).
     */
    public function settle(User $user): void
    {
        foreach ($this->plan($user) as $step) {
            // P313.05 (TCK-3657) — l'agence est relue sous le verrou que prendra son écriture : une suspension
            // posée depuis `plan()` tient. Pas un `for update`, qui heurterait la clé étrangère du journal.
            $agency = Agency::query()->whereKey($step['agency']->id)->lock('for no key update')->first();
            if ($agency === null) {
                continue;
            }
            $previous = ['status' => $agency->status?->value, 'primary_admin_id' => $agency->primary_admin_id];

            if ($step['outcome'] === self::TRANSFER) {
                $agency->forceFill(['primary_admin_id' => $step['successor']])->save();
            } else {
                $this->deactivate($agency);
            }

            activity('Agency')
                ->performedOn($agency)
                ->withProperties($previous + ['erased_user_id' => $user->id, 'outcome' => $step['outcome'], 'successor_id' => $step['successor']])
                ->event('agency.admin_erased')
                ->log('agency.admin_erased');
        }
    }

    /**
     * ADR-0048, amendement du 2026-10-24, point 1 — depuis `active` seulement : passer `inactive` une
     * agence `suspended` lèverait le verrou d'écriture posé par la plateforme.
     */
    private function deactivate(Agency $agency): void
    {
        if ($this->canDeactivate($agency)) {
            $agency->forceFill(['status' => AgencyStatus::Inactive])->save();
        }
    }

    private function canDeactivate(Agency $agency): bool
    {
        return $agency->status === AgencyStatus::Active;
    }

    private function hasOtherStaff(Agency $agency, User $user): bool
    {
        foreach ([AgencyAdminProfile::class, AgentProfile::class] as $class) {
            if ($class::query()->where('agency_id', $agency->id)->where('user_id', '!=', $user->id)->active()->exists()) {
                return true;
            }
        }

        return false;
    }
}
