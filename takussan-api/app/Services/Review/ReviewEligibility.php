<?php

namespace App\Services\Review;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CollaboratorRole;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\Review;
use App\Models\User;
use App\Rules\PersonnelDeLAgence;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Property\BailleurDuBien;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\Relation;

/**
 * TCK-597 (ADR-0043 §3) — QUI peut noter QUOI, et sur quelle PREUVE. Écrit une fois, lu par les
 * `authorize()` des quatre FormRequest de dépôt et par `GET /api/me/review-opportunities`.
 *
 *  - bien : une réservation `confirmed`/`completed` ou un bail `active`/`terminating`/`terminated`/`expired`
 *    dont l'auteur est le client (règle existante) ;
 *  - agent : une visite `completed` qu'il a menée, ou un bail / une réservation honorés dont il est
 *    un sujet « agent » (TCK-2062, amendement d'ADR-0043 du 2026-10-23, cf. {@see self::agentSubjectIds()})
 *    — jamais soi-même, jamais le bailleur ;
 *  - agence : un bail de l'agence dont l'auteur est le locataire (règle existante, tout statut) ;
 *  - prestataire : une intervention `completed`/`closed` qui lui était assignée, notée par son
 *    demandeur ou par le personnel de l'agence du bien.
 */
class ReviewEligibility
{
    public const BOOKING_STATUSES = [BookingStatus::Completed, BookingStatus::Confirmed];

    /** TCK-1804 (P162.07) — le préavis compris : l'avis est ouvert avant comme après lui. */
    public const LEASE_STATUSES = [LeaseStatus::Active, LeaseStatus::Terminating, LeaseStatus::Terminated, LeaseStatus::Expired];

    public const MAINTENANCE_STATUSES = [MaintenanceStatus::Completed, MaintenanceStatus::Closed];

    public function __construct(private readonly MembershipCapabilityResolver $memberships) {}

    /** La preuve (réservation ou bail) qui permet de noter le bien, ou `null`. */
    public function forProperty(User $author, Property $property): ?Model
    {
        return $this->bookingsOf($author)->where('property_id', $property->id)->first()
            ?? $this->leasesOf($author)->where('property_id', $property->id)->first();
    }

    /** Règle existante, reprise telle quelle : un bail de l'agence, quel que soit son statut. */
    public function forAgency(User $author, Agency $agency): ?Lease
    {
        return $agency->leases()
            ->whereHas('tenant', fn ($q) => $q->where('user_id', $author->id))
            ->orderBy('id')
            ->first();
    }

    /** La preuve (visite, bail ou réservation) qui permet de noter l'agent, ou `null`. */
    public function forAgent(User $author, User $agent): ?Model
    {
        if ($author->id === $agent->id) {
            return null;
        }

        $visit = $this->visitsOf($author)->where('agent_id', $agent->id)->first();
        if ($visit !== null) {
            return $visit;
        }

        foreach ([...$this->leasesOf($author)->get(), ...$this->bookingsOf($author)->get()] as $proof) {
            if (in_array($agent->id, $this->agentSubjectIds($proof), true)) {
                return $proof;
            }
        }

        return null;
    }

    /**
     * TCK-2062 (P160.05, ADR-0043 amendement du 2026-10-23) — les sujets « agent » d'un bail ou d'une
     * réservation honorés : l'agent du bail (`leases.agent_id`, une réservation n'en a pas), les
     * collaborateurs `agent`/`manager` encore du personnel de l'agence du bien, le créateur
     * du bien s'il en est du personnel. Jamais le bailleur, même s'il figure parmi eux : le bailleur
     * du bail, et quiconque tient un profil propriétaire dans l'agence du bien (l'hôte d'une agence
     * `individual` compris). Tout statut de profil propriétaire écarte : c'est la voie la plus
     * étroite, celle de {@see BailleurDuBien::est()}.
     *
     * `properties.user_id` était pris tel quel : sur le bien d'un bailleur, le locataire était invité
     * à noter son bailleur comme agent, et ne pouvait pas noter l'agent de son bail.
     *
     * @return list<int>
     */
    private function agentSubjectIds(Lease|Booking $proof): array
    {
        return $this->agentSubjectIdsParPreuve([$proof])[0];
    }

    /**
     * {@see self::agentSubjectIds()} pour plusieurs preuves. TCK-4104 — les biens, leurs collaborateurs et leurs bailleurs se
     * lisent une fois pour toutes, là où chaque preuve posait cinq requêtes.
     *
     * @param  list<Lease|Booking>  $proofs
     * @return list<list<int>> dans l'ordre des preuves
     */
    private function agentSubjectIdsParPreuve(array $proofs): array
    {
        $properties = Property::withTrashed()
            ->whereIn('id', array_unique(array_map(fn (Lease|Booking $proof): int => (int) $proof->property_id, $proofs)))
            ->with([
                'owner',
                'collaborators' => fn ($q) => $q->whereIn('role', [CollaboratorRole::Agent->value, CollaboratorRole::Manager->value])->orderBy('id'),
                'collaborators.user',
            ])
            ->get(['id', 'user_id', 'agency_id'])
            ->keyBy('id');

        $candidates = array_map(fn (Lease|Booking $proof): array => self::agentCandidates($proof, $properties->get($proof->property_id)), $proofs);
        $owners = OwnerProfile::query()
            ->whereIn('agency_id', $properties->pluck('agency_id')->filter()->unique()->values())
            ->whereIn('user_id', array_unique(array_merge([], ...$candidates)))
            ->get(['agency_id', 'user_id'])
            ->groupBy('agency_id')
            ->map(fn ($profiles) => $profiles->pluck('user_id')->map(fn ($id) => (int) $id)->all());

        return array_map(function (Lease|Booking $proof, array $ids) use ($properties, $owners): array {
            $landlordId = $proof instanceof Lease && $proof->landlord_id !== null ? (int) $proof->landlord_id : null;
            $landlords = $owners->get($properties->get($proof->property_id)?->agency_id ?? 0, []);

            return array_values(array_unique(array_filter(
                $ids,
                fn (int $id) => $id !== $landlordId && ! in_array($id, $landlords, true),
            )));
        }, $proofs, $candidates);
    }

    /**
     * @param  Property|null  $property  avec son titulaire et ses collaborateurs `agent`/`manager`
     * @return list<int>
     */
    private static function agentCandidates(Lease|Booking $proof, ?Property $property): array
    {
        if ($property === null) {
            return [];
        }

        $candidates = [];
        if ($proof instanceof Lease && $proof->agent_id !== null) {
            $candidates[] = (int) $proof->agent_id;
        }
        if ($property->agency_id !== null) {
            $agencyId = (int) $property->agency_id;
            foreach ($property->collaborators as $collaborator) {
                if (PersonnelDeLAgence::estPersonnel($collaborator->user, $agencyId)) {
                    $candidates[] = (int) $collaborator->user_id;
                }
            }
            if (PersonnelDeLAgence::estPersonnel($property->owner, $agencyId)) {
                $candidates[] = (int) $property->user_id;
            }
        }

        return $candidates;
    }

    public function forServiceProvider(User $author, ServiceProviderProfile $provider, ?MaintenanceRequest $intervention): bool
    {
        if ($intervention === null
            || $author->id === $provider->user_id
            || (int) $intervention->assigned_to !== (int) $provider->user_id
            || ! in_array($intervention->status, self::MAINTENANCE_STATUSES, true)) {
            return false;
        }

        if ((int) $intervention->requester_id === $author->id) {
            return true;
        }

        $agencyId = Property::withTrashed()->whereKey($intervention->property_id)->value('agency_id');

        return $agencyId !== null && $this->memberships->isStaffAt($author, (int) $agencyId);
    }

    /**
     * Les sujets que l'auteur peut noter et n'a pas encore notés, avec leur preuve.
     *
     * @return list<array{type: string, subject: array<string, mixed>, context: array{type: string, id: int}}>
     */
    public function opportunities(User $author): array
    {
        // verif-597 M2 — un avis retiré par la plateforme ferme l'invitation, comme un avis publié.
        $reviewed = Review::withTrashed()->where('author_id', $author->id)
            ->get(['reviewable_type', 'reviewable_id', 'context_type', 'context_id']);
        $done = fn (string $type, int $id) => $reviewed->contains(fn (Review $r) => $r->reviewable_type === $type && (int) $r->reviewable_id === $id);

        $items = [];
        $push = function (string $kind, Model $subject, array $label, Model $proof) use (&$items): void {
            $key = $kind.':'.$subject->getKey().($kind === 'service_provider' ? ':'.$proof->getKey() : '');
            $items[$key] ??= [
                'type' => $kind,
                'subject' => ['id' => $subject->getKey()] + $label,
                'context' => ['type' => self::contextKind($proof), 'id' => (int) $proof->getKey()],
            ];
        };

        $leases = $this->leasesOf($author)->with('property.agency')->get();
        $bookings = $this->bookingsOf($author)->with('property')->get();
        $visits = $this->visitsOf($author)->whereNotNull('agent_id')->with('agent', 'property')->get();

        foreach ([...$bookings, ...$leases] as $proof) {
            $property = $proof->property;
            if ($property !== null && ! $done(Property::class, $property->id)) {
                $push('property', $property, ['title' => $property->title, 'slug' => $property->slug], $proof);
            }
        }
        $contrats = [...$leases, ...$bookings];
        $sujets = $this->agentSubjectIdsParPreuve($contrats);
        $comptes = User::query()->whereIn('id', array_unique(array_merge([], ...$sujets)))->orderBy('id')->get();
        $parPreuve = [
            ...$visits->map(fn (PropertyVisit $visit): array => [$visit, [$visit->agent]]),
            ...array_map(fn (Lease|Booking $proof, array $ids): array => [$proof, $comptes->whereIn('id', $ids)], $contrats, $sujets),
        ];
        foreach ($parPreuve as [$proof, $agents]) {
            foreach ($agents as $agent) {
                if ($agent !== null && $agent->id !== $author->id && ! $done(User::class, $agent->id)) {
                    $push('agent', $agent, ['title' => $agent->full_name, 'slug' => $agent->slugDeFiche()], $proof);
                }
            }
        }
        foreach ($leases as $lease) {
            $agency = $lease->property?->agency;
            if ($agency !== null && ! $done(Agency::class, $agency->id)) {
                $push('agency', $agency, ['title' => $agency->name, 'slug' => $agency->slug], $lease);
            }
        }

        $interventions = MaintenanceRequest::query()
            ->where('requester_id', $author->id)
            ->whereIn('status', self::MAINTENANCE_STATUSES)
            ->whereNotNull('assigned_to')
            ->get();
        $providers = ServiceProviderProfile::query()->with('user')
            ->whereIn('user_id', $interventions->pluck('assigned_to'))->get()->keyBy('user_id');
        foreach ($interventions as $intervention) {
            $provider = $providers->get($intervention->assigned_to);
            $already = $reviewed->contains(fn (Review $r) => $r->context_type === MaintenanceRequest::class && (int) $r->context_id === $intervention->id);
            if ($provider !== null && $provider->user_id !== $author->id && ! $already) {
                $push('service_provider', $provider, ['title' => $provider->user?->full_name, 'slug' => null], $intervention);
            }
        }

        return array_values($items);
    }

    /**
     * TCK-2863 — l'invitation à noter après un bail CLÔTURÉ (`terminated` ou `expired`) depuis moins
     * de `reviews.lease_closed_window_days` jours (90 par défaut) : la carte « Bail clôturé le … »
     * du profil du locataire. La cible est le bien du bail, avec ce bail pour preuve ; elle n'est
     * offerte que tant que l'avis du bien l'est — la règle de {@see self::opportunities()} (le
     * même `leasesOf()`, le même « déjà noté »), pas une copie.
     *
     * La date de clôture est `terminated_at` pour un bail résilié, `end_date` sinon.
     *
     * @return list<array{kind: string, lease: array{id: int, end_date: string, property_title: string|null}, target: array{type: string, subject: array<string, mixed>, context: array{type: string, id: int}}}>
     */
    public function closedLeaseOpportunities(User $author): array
    {
        $today = now()->startOfDay();
        $since = $today->copy()->subDays((int) config('reviews.lease_closed_window_days', 90));
        $reviewedProperties = Review::withTrashed()->where('author_id', $author->id)
            ->where('reviewable_type', Property::class)
            ->pluck('reviewable_id')->map(fn ($id) => (int) $id)->all();

        $items = [];
        $leases = $this->leasesOf($author)
            ->whereIn('status', [LeaseStatus::Terminated, LeaseStatus::Expired])
            ->with('property')
            ->get();
        foreach ($leases as $lease) {
            $closedOn = $lease->status === LeaseStatus::Terminated && $lease->terminated_at !== null
                ? $lease->terminated_at->copy()->startOfDay()
                : $lease->end_date?->copy()->startOfDay();
            $property = $lease->property;
            if ($closedOn === null || $property === null
                || $closedOn->lt($since) || $closedOn->gt($today)
                || in_array((int) $property->id, $reviewedProperties, true)
                || isset($items[$property->id])) {
                continue;
            }
            $items[$property->id] = [
                'kind' => 'lease_closed',
                'lease' => ['id' => (int) $lease->id, 'end_date' => $closedOn->toDateString(), 'property_title' => $property->title],
                'target' => [
                    'type' => 'property',
                    'subject' => ['id' => $property->id, 'title' => $property->title, 'slug' => $property->slug],
                    'context' => ['type' => 'lease', 'id' => (int) $lease->id],
                ],
            ];
        }

        return array_values($items);
    }

    public static function contextKind(Model $proof): string
    {
        return match (true) {
            $proof instanceof PropertyVisit => 'visit',
            $proof instanceof Lease => 'lease',
            $proof instanceof Booking => 'booking',
            $proof instanceof MaintenanceRequest => 'maintenance_request',
        };
    }

    /**
     * TCK-2522 (contre-vérification du 2026-11-09) — le même vocabulaire que {@see self::contextKind()},
     * lu depuis la colonne `reviews.context_type`, sans charger la preuve : une fiche publique dit
     * d'où parle un avis (bail, séjour, visite, intervention) sans jamais toucher au contrat
     * lui-même. Un type inconnu — ou une ligne sans contexte — rend `null`, jamais une erreur.
     */
    public static function contextKindOf(?string $morphType): ?string
    {
        if ($morphType === null || $morphType === '') {
            return null;
        }
        $classe = Relation::getMorphedModel($morphType) ?? $morphType;

        return match ($classe) {
            PropertyVisit::class => 'visit',
            Lease::class => 'lease',
            Booking::class => 'booking',
            MaintenanceRequest::class => 'maintenance_request',
            default => null,
        };
    }

    /** @return Builder<Booking> */
    private function bookingsOf(User $author): Builder
    {
        return Booking::query()
            ->whereIn('status', self::BOOKING_STATUSES)
            ->whereHas('customer', fn ($q) => $q->where('user_id', $author->id))
            ->orderBy('id');
    }

    /** @return Builder<Lease> */
    private function leasesOf(User $author): Builder
    {
        return Lease::query()
            ->whereIn('status', self::LEASE_STATUSES)
            ->whereHas('tenant', fn ($q) => $q->where('user_id', $author->id))
            ->orderBy('id');
    }

    /** @return Builder<PropertyVisit> */
    private function visitsOf(User $author): Builder
    {
        return PropertyVisit::query()
            ->where('status', VisitStatus::Completed)
            ->where(fn ($q) => $q->where('visitor_id', $author->id)
                ->orWhereHas('customer', fn ($c) => $c->where('user_id', $author->id)))
            ->orderBy('id');
    }
}
