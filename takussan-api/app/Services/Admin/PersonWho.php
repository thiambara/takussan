<?php

namespace App\Services\Admin;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Agency;
use App\Models\Lease;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\PlatformProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use App\Services\Auth\LoginLock;
use Illuminate\Support\Collection;

/**
 * TCK-3081 — « qui est cette personne ? », d'un coup d'œil : la liste des personnes de la console, le registre
 * des demandes de droits. Des CODES (`tenant`, `owner`, `agent`, `agency_admin`, `service_provider`, `operator`,
 * `customer`), que le front traduit ; l'agence nommée quand le rattachement en a une.
 *
 * Calculé PAR LOT : une requête par type de rattachement (et une pour les agences), jamais une par personne — une
 * page de 20 lignes coûte le même nombre de requêtes qu'une page de 2.
 */
class PersonWho
{
    public const TENANT = 'tenant';

    public const OWNER = 'owner';

    public const AGENT = 'agent';

    public const AGENCY_ADMIN = 'agency_admin';

    public const SERVICE_PROVIDER = 'service_provider';

    public const OPERATOR = 'operator';

    public const CUSTOMER = 'customer';

    /**
     * @param  iterable<int>  $userIds
     * @return array<int, list<array{kind: string, agency: array{id: int, name: string|null}|null, level: string|null}>>
     */
    public function forUserIds(iterable $userIds): array
    {
        $ids = collect($userIds)->map(fn ($id) => (int) $id)->unique()->values();
        if ($ids->isEmpty()) {
            return [];
        }

        // Une ligne (user_id, agency_id) par rattachement, et le type qui la nomme.
        $rows = collect();

        // Bail en cours, préavis compris (la règle de `hasActiveTenantLease()`, TCK-492).
        Lease::query()
            ->join('customers', 'customers.id', '=', 'leases.tenant_id')
            ->whereIn('customers.user_id', $ids)
            ->whereIn('leases.status', User::ACTIVE_TENANT_LEASE_STATUSES)
            ->orderBy('leases.id')
            ->get(['customers.user_id as person_id', 'leases.agency_id as agency_id'])
            ->each(fn ($row) => $rows->push([self::TENANT, (int) $row->person_id, $row->agency_id]));

        foreach ([
            self::OWNER => OwnerProfile::class,
            self::AGENT => AgentProfile::class,
            self::AGENCY_ADMIN => AgencyAdminProfile::class,
        ] as $kind => $model) {
            $model::query()->whereIn('user_id', $ids)->orderBy('id')->get(['user_id', 'agency_id'])
                ->each(fn ($row) => $rows->push([$kind, (int) $row->user_id, $row->agency_id]));
        }

        ServiceProviderProfile::query()->whereIn('user_id', $ids)->orderBy('id')->get(['user_id'])
            ->each(fn ($row) => $rows->push([self::SERVICE_PROVIDER, (int) $row->user_id, null]));

        $levels = PlatformProfile::query()->whereIn('user_id', $ids)->whereNull('revoked_at')->get(['user_id', 'level'])
            ->mapWithKeys(fn (PlatformProfile $p) => [(int) $p->user_id => $p->level?->value]);

        $agencies = Agency::query()
            ->whereIn('id', $rows->pluck(2)->filter()->unique()->values())
            ->get(['id', 'name'])
            ->keyBy('id');

        $who = [];
        foreach ($ids as $id) {
            $who[$id] = [];
        }
        $seen = [];
        foreach ($rows as [$kind, $userId, $agencyId]) {
            $key = $kind.'|'.$userId.'|'.($agencyId ?? '');
            if (isset($seen[$key])) {
                continue;
            }
            $seen[$key] = true;
            $agency = $agencyId !== null ? $agencies->get($agencyId) : null;
            $who[$userId][] = [
                'kind' => $kind,
                'agency' => $agencyId === null ? null : ['id' => (int) $agencyId, 'name' => $agency?->name],
                'level' => null,
            ];
        }
        foreach ($levels as $userId => $level) {
            $who[$userId][] = ['kind' => self::OPERATOR, 'agency' => null, 'level' => $level];
        }
        foreach ($who as $userId => $entries) {
            if ($entries === []) {
                $who[$userId] = [['kind' => self::CUSTOMER, 'agency' => null, 'level' => null]];
            }
        }

        return $who;
    }

    /** @param  Collection<int, User>  $users  pose `who` (attribut non persisté) sur chaque personne */
    public function attach(Collection $users): void
    {
        $who = $this->forUserIds($users->pluck('id'));
        $users->each(fn (User $user) => $user->setAttribute('admin_who', $who[(int) $user->id] ?? []));
    }

    /** La requête des personnes verrouillées par le mot de passe : `metadata.locked_at` qui court encore. */
    public static function lockedSql(): string
    {
        return "jsonb_typeof(users.metadata->'locked_at') = 'string' AND (users.metadata->>'locked_at')::timestamptz > ?";
    }

    public static function lockedSince(): string
    {
        return (string) BaseResource::instantOnWire(now()->subMinutes(LoginLock::LOCK_MINUTES));
    }
}
