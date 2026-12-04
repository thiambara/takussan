<?php

namespace App\Services\Announcements;

use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\AnnouncementAudience;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Lease;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;

/**
 * TCK-3054 (ADR-0005, amendement du 2026-12-03) — LE public d'une annonce, restreint par ses
 * agences, en une portée SQL sur `users`. C'est la seule définition du ciblage :
 * {@see AnnouncementResolver::matches()} la lit pour un compte, et le compte d'audience la compte.
 * La part progressive, un hachage PHP (`bucket()`), s'applique ensuite, des deux côtés.
 *
 * - public = (rôles cochés) ∪ (critères cochés) ; aucun des deux → tout le monde ;
 * - agences cochées : un rôle d'agence n'est retenu que TENU, actif, dans une agence cochée ; un rôle
 *   sans agence demande en plus un profil actif dans une agence cochée ; un critère, un bail, une
 *   réservation ou une visite sur un bien d'une agence cochée ; sans rôle ni critère, un profil
 *   actif dans une agence cochée.
 *
 * Un profil compte s'il est `active` (la règle d'`ActiveProfileResolver::isActiveProfile()`) ; le
 * profil plateforme, s'il n'est pas révoqué (`PlatformProfile::isActive()`).
 */
final class AnnouncementAudienceScope
{
    /** Les profils d'agence et le rôle qu'ils portent, comme `HasProfiles::AGENCY_PROFILE_RELATIONS`. */
    private const AGENCY_ROLES = [
        'agency_admin' => 'agencyAdminProfiles',
        'agent' => 'agentProfiles',
        'owner' => 'ownerProfiles',
    ];

    /**
     * Les comptes du public, restreint par les agences — SANS la part progressive.
     *
     * @param  array<string,mixed>  $segment
     * @return Builder<User>
     */
    public function users(array $segment): Builder
    {
        $roles = $this->liste($segment['roles'] ?? null, 'strval');
        $audiences = $this->liste($segment['audiences'] ?? null, 'strval');
        $agences = $this->liste($segment['agency_ids'] ?? null, 'intval');

        $query = User::query();

        if ($roles === [] && $audiences === []) {
            return $agences === [] ? $query : $query->where(fn (Builder $q) => $this->profilActifDansLesAgences($q, $agences));
        }

        return $query->where(function (Builder $public) use ($roles, $audiences, $agences): void {
            foreach ($roles as $role) {
                $public->orWhere(fn (Builder $q) => $this->role($q, $role, $agences));
            }
            foreach ($audiences as $audience) {
                $public->orWhere(fn (Builder $q) => $this->critere($q, $audience, $agences));
            }
        });
    }

    /** @param list<int> $agences */
    private function role(Builder $query, string $role, array $agences): void
    {
        if (isset(self::AGENCY_ROLES[$role])) {
            $query->whereHas(self::AGENCY_ROLES[$role], fn (Builder $p) => $p
                ->where('status', 'active')
                ->when($agences !== [], fn (Builder $p) => $p->whereIn('agency_id', $agences)));

            return;
        }

        match ($role) {
            'super_admin' => $query->whereHas('platformProfile', fn (Builder $p) => $p
                ->whereNull('revoked_at')
                ->where('level', PlatformProfileLevel::SuperAdmin->value)),
            'service_provider' => $query->whereHas('serviceProviderProfile', fn (Builder $p) => $p->where('status', 'active')),
            // Le plancher : toute identité authentifiée (`HasProfiles::profileTypes()`).
            // ⚠ une portée vide serait ÉCARTÉE par Laravel dans le `orWhere` du public : on l'écrit.
            'customer' => $query->whereRaw('1 = 1'),
            // Le rôle dérivé : la règle de `hasActiveTenantLease()`, sans agence.
            'tenant' => $this->critere($query, AnnouncementAudience::Tenants->value, []),
            // Un slug qu'aucun compte ne porte n'atteint personne, comme avant.
            default => $query->whereRaw('1 = 0'),
        };

        // Un rôle sans agence, sous une restriction d'agence : le compte doit AUSSI y avoir un profil actif.
        if ($agences !== []) {
            $query->where(fn (Builder $q) => $this->profilActifDansLesAgences($q, $agences));
        }
    }

    /**
     * Les critères de public, une définition chacun.
     *
     * @param  list<int>  $agences
     */
    private function critere(Builder $query, string $audience, array $agences): void
    {
        match (AnnouncementAudience::tryFrom($audience)) {
            // Titulaire d'un bail EN COURS (`active`, `terminating`) : `hasActiveTenantLease()`.
            AnnouncementAudience::Tenants => $query->whereHas('tenantLeases', fn (Builder $l) => $l
                ->whereIn('leases.status', Lease::ONGOING_STATUSES)
                ->when($agences !== [], fn (Builder $l) => $l->whereIn('leases.property_id', $this->biensDesAgences($agences)))),
            // Une réservation par sa fiche client, ou une visite comme visiteur ou par sa fiche client.
            AnnouncementAudience::Clients => $query->where(fn (Builder $q) => $q
                ->whereExists(Booking::query()
                    ->selectRaw('1')
                    ->whereIn('bookings.customer_id', $this->fichesDuCompte())
                    ->when($agences !== [], fn (Builder $b) => $b->whereIn('bookings.property_id', $this->biensDesAgences($agences)))
                    ->toBase())
                ->orWhereExists(PropertyVisit::query()
                    ->selectRaw('1')
                    ->where(fn (Builder $v) => $v
                        ->whereColumn('property_visits.visitor_id', 'users.id')
                        ->orWhereIn('property_visits.customer_id', $this->fichesDuCompte()))
                    ->when($agences !== [], fn (Builder $v) => $v->whereIn('property_visits.property_id', $this->biensDesAgences($agences)))
                    ->toBase())),
            // Un critère inconnu n'atteint personne (la validation le refuse à l'entrée).
            null => $query->whereRaw('1 = 0'),
        };
    }

    /** @param list<int> $agences */
    private function profilActifDansLesAgences(Builder $query, array $agences): void
    {
        foreach (self::AGENCY_ROLES as $relation) {
            $query->orWhereHas($relation, fn (Builder $p) => $p->where('status', 'active')->whereIn('agency_id', $agences));
        }
    }

    /** Les fiches client NON supprimées du compte de la ligne `users` en cours. */
    private function fichesDuCompte(): \Illuminate\Database\Query\Builder
    {
        return Customer::query()->select('customers.id')->whereColumn('customers.user_id', 'users.id')->toBase();
    }

    /** @param list<int> $agences */
    private function biensDesAgences(array $agences): \Illuminate\Database\Query\Builder
    {
        return Property::query()->withTrashed()->select('properties.id')->whereIn('properties.agency_id', $agences)->toBase();
    }

    /**
     * @param  callable(mixed): (int|string)  $cast
     * @return list<int|string>
     */
    private function liste(mixed $valeur, callable $cast): array
    {
        return is_array($valeur) ? array_values(array_unique(array_map($cast, $valeur))) : [];
    }
}
