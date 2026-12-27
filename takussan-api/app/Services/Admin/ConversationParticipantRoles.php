<?php

namespace App\Services\Admin;

use App\Models\Customer;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Messaging\RelationsAuFil;
use App\Services\Property\BailleurDuBien;
use Illuminate\Support\Collection;

/**
 * TCK-3051 — le rôle CODÉ d'un participant dans le contexte d'un fil, pour la console (le super-admin
 * lit tout : aucune policy de lecteur, à la différence de {@see RelationsAuFil}).
 *
 * Ordre : `service_provider` (l'assigné de l'intervention du fil) → `tenant` (titulaire du bail) →
 * `owner` (bailleur du bail ou du bien, {@see BailleurDuBien}) → `agency_admin` / `agent` (personnel
 * actif de l'agence du fil, sinon d'une autre agence, dont le nom est rendu) → `service_provider`
 * (profil prestataire) → `client` (client de l'agence du fil) → `owner` (profil propriétaire de
 * l'agence du fil) → `other`. Les profils se chargent en lots pour toute la page.
 */
final class ConversationParticipantRoles
{
    /** @var Collection<int,Collection<int,int>> */
    private Collection $admins;

    /** @var Collection<int,Collection<int,int>> */
    private Collection $agents;

    /** @var array<int,true> */
    private array $providers;

    /** @var Collection<int,Collection<int,int>> */
    private Collection $clients;

    /** @var Collection<int,Collection<int,int>> */
    private Collection $owners;

    /**
     * @param  Collection<int,int>  $userIds
     * @param  Collection<int,int>  $agencyIds  les agences des fils de la page
     */
    public function __construct(Collection $userIds, Collection $agencyIds)
    {
        $byUser = fn (Collection $rows) => $rows->groupBy('user_id')
            ->map(fn (Collection $g) => $g->pluck('agency_id')->map(fn ($a) => (int) $a)->values());

        $this->admins = $byUser(AgencyAdminProfile::query()->active()->whereIn('user_id', $userIds)->orderBy('id')->get(['user_id', 'agency_id']));
        $this->agents = $byUser(AgentProfile::query()->active()->whereIn('user_id', $userIds)->orderBy('id')->get(['user_id', 'agency_id']));
        $this->providers = array_fill_keys(
            ServiceProviderProfile::query()->whereIn('user_id', $userIds)->pluck('user_id')->map(fn ($id) => (int) $id)->all(),
            true,
        );
        $this->clients = $byUser(Customer::query()->whereIn('user_id', $userIds)->whereIn('agency_id', $agencyIds)->get(['user_id', 'agency_id']));
        $this->owners = $byUser(OwnerProfile::query()->whereIn('user_id', $userIds)->whereIn('agency_id', $agencyIds)->get(['user_id', 'agency_id']));
    }

    /** @return Collection<int,int> les agences du personnel, dont il faut le nom */
    public function staffAgencyIds(): Collection
    {
        return $this->admins->flatten()->merge($this->agents->flatten())->unique()->values();
    }

    /** @return array{0: string, 1: int|null} le rôle et l'agence à nommer */
    public function of(int $userId, ?int $agencyId, ?Lease $lease, ?Property $property, ?MaintenanceRequest $maintenance): array
    {
        if ($maintenance !== null && (int) $maintenance->assigned_to === $userId) {
            return ['service_provider', null];
        }
        if ($lease !== null && $lease->tenant !== null && (int) $lease->tenant->user_id === $userId) {
            return ['tenant', null];
        }
        if (($lease !== null && (int) $lease->landlord_id === $userId && BailleurDuBien::est(User::query()->find($userId), $lease->landlord_id, $lease->agency_id, $lease))
            || ($property !== null && (int) $property->user_id === $userId && BailleurDuBien::est(User::query()->find($userId), $property->user_id, $property->agency_id, $property))) {
            return ['owner', null];
        }
        foreach (['agency_admin' => $this->admins, 'agent' => $this->agents] as $role => $profiles) {
            $agencies = $profiles->get($userId);
            if ($agencies !== null && $agencyId !== null && $agencies->contains($agencyId)) {
                return [$role, $agencyId];
            }
        }
        foreach (['agency_admin' => $this->admins, 'agent' => $this->agents] as $role => $profiles) {
            $agencies = $profiles->get($userId);
            if ($agencies !== null && $agencies->isNotEmpty()) {
                return [$role, $agencies->first()];
            }
        }
        if (isset($this->providers[$userId])) {
            return ['service_provider', null];
        }
        if ($agencyId !== null && ($this->clients->get($userId)?->contains($agencyId) ?? false)) {
            return ['client', null];
        }
        if ($agencyId !== null && ($this->owners->get($userId)?->contains($agencyId) ?? false)) {
            return ['owner', null];
        }

        return ['other', null];
    }
}
