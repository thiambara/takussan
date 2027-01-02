<?php

namespace App\Services\Calendar;

use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CollaboratorRole;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\TaskStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\Task;
use App\Models\User;
use App\Services\Lease\BauxEnCours;
use App\Services\Lecture\InterventionsLisibles;
use App\Services\Lecture\TachesLisibles;
use App\Services\Maintenance\ProviderEligibility;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Property\BailleurDuBien;
use App\Services\Visit\VisitSchedulingService;
use App\Support\DayRange;
use DateTimeImmutable;
use DateTimeZone;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\SoftDeletingScope;
use Illuminate\Database\Query\JoinClause;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

/**
 * TCK-591 — les événements d'agenda d'un utilisateur, pour la console (`GET /api/calendar`) et pour
 * le flux iCalendar (ADR-0034). Un seul corps : le flux rend exactement ce que la console rendrait.
 *
 * ## Le périmètre (non super-admin)
 *
 * Il ne lit plus `$user->agency_id` — l'agence du profil actif QUEL QU'IL SOIT : un bailleur de
 * l'agence voyait les réservations et visites de tous les biens de l'agence. Les biens visibles sont :
 *
 *   · ceux dont l'appelant est propriétaire (`user_id`) ;
 *   · ceux de l'agence où il est PERSONNEL (`$staffAgencyId`, prédicat de TCK-587) ;
 *   · ceux dont il est collaborateur `agent` ou `manager`, encore personnel de l'agence du bien
 *     (TCK-4033 : `accepted_at`, que rien n'écrit, n'est plus lu).
 *
 * La branche « visite dont je suis l'agent » (`agent_id = moi`) ne s'ajoute plus SANS condition :
 * un agent retiré de l'agence voyait encore, dans son agenda, les visites qui lui restaient
 * assignées. Elle n'est plus qu'un filtre (`mine`), à l'intérieur du périmètre.
 *
 * Les tâches sont personnelles (un sous-ensemble de `TachesLisibles`, TCK-3006) ; les interventions planifiées
 * suivent le périmètre des biens, plus celles assignées à l'appelant (le prestataire).
 *
 * TCK-3958 (P342.09) — `$asLandlord` borne les cinq types aux biens dont l'appelant est le bailleur
 * ({@see BailleurDuBien}) : l'espace de bailleur d'un membre du personnel. Il ne fait que restreindre.
 *
 * ## La forme des dates : heure murale UTC, exception délibérée à ADR-0018 (TCK-1502, P94.02)
 *
 * `start` et `end` sortent en `toDateTimeString()` (`2026-10-18 21:54:01`, sans `T` ni fuseau),
 * instants et journées entières confondus. Le front (`parseServerDate`) lit cette forme en heure
 * LOCALE du navigateur, et toute la grille raisonne en dates locales : l'agenda affiche l'heure
 * murale, quel que soit le fuseau. Passer ici à `iso()` décalerait toutes les heures de l'agenda
 * d'un navigateur hors UTC. Changer de contrat se fait des deux côtés à la fois ; les deux tests
 * qui l'épinglent : `CalendarWallClockFormTest` et `calendar-date.heure-murale.test.ts`.
 */
class CalendarEventCollector
{
    public const TYPES = ['booking', 'visit', 'task', 'lease_event', 'maintenance'];

    /** Les types que la console demande quand l'appel n'en nomme aucun (contrat d'origine). */
    public const DEFAULT_TYPES = ['booking', 'visit'];

    /**
     * L'agence de l'agenda (console et lien) : celle du PROFIL ACTIF. Sous un profil prestataire,
     * aucune — l'agenda du prestataire, et son lien sans agence (ADR-0034 §2).
     *
     * TCK-591 (verif-591 passe 3, P3-1) — `staffAgencyId()` retombe sur l'agence où l'on est
     * personnel même sous le profil prestataire, qui n'a pas d'agence : un compte agent de A et
     * prestataire perdait de la console ET du lien sa prestation hors de A.
     */
    public static function agencyOf(Request $request): ?int
    {
        if ($request->activeProfile() instanceof ServiceProviderProfile) {
            return null;
        }

        return $request->user()?->staffAgencyId();
    }

    /**
     * @param  list<string>  $types
     * @param  list<int>  $propertyIds
     * @return Collection<int, array<string, mixed>>
     */
    public function collect(
        User $user,
        ?int $staffAgencyId,
        Carbon $start,
        Carbon $end,
        array $types,
        bool $mine = false,
        ?int $propertyId = null,
        array $propertyIds = [],
        bool $asLandlord = false,
    ): Collection {
        $isAdmin = $user->agitEnConsole();
        $userId = (int) $user->id;
        // TCK-591 (verif-591 B1) — une affectation n'ouvre l'agenda que dans les agences où l'on est
        // personnel ; le prestataire, qui n'est personnel nulle part, garde ses interventions.
        $staffAgencyIds = $isAdmin ? [] : app(MembershipCapabilityResolver::class)->staffAgencyIds($user);
        $isProvider = ! $isAdmin && $user->serviceProviderProfile()->active()->exists();
        // verif-591 passe 2 (N2, ADR-0034) — une agence donnée (le lien, ou le profil actif de la
        // console) borne aussi les tâches et interventions à CETTE agence : un flux n'agrège jamais
        // deux agences. Le lien de A servait la tâche et l'intervention de B au même agent ; révoqué
        // ou divulgué dans A, il exposait B, qui ne pouvait ni le voir ni le couper. « Toutes mes
        // agences » reste la forme de `GET /api/tasks`.
        if (! $isAdmin && $staffAgencyId !== null) {
            $staffAgencyIds = array_values(array_intersect($staffAgencyIds, [$staffAgencyId]));
        }
        // Le prestataire n'est borné nulle part, sauf dans l'agenda d'une agence.
        $unboundedProvider = $isProvider && $staffAgencyId === null;
        // TCK-592 — une intervention assignée ne s'affiche que là où l'appelant la GARDE, au sens de
        // la policy (`ProviderEligibility`) : une collaboration en pause laisse `assigned_to` en
        // place, et l'agenda servait encore le bien et la date au prestataire que la policy refuse.
        $assignableAgencyIds = $unboundedProvider
            ? app(ProviderEligibility::class)->agencyIdsWhereAssignable($user)
            : $staffAgencyIds;

        $restrict = function (Builder $q, string $propertyKey = 'property_id') use ($propertyId, $propertyIds, $isAdmin, $userId, $staffAgencyId, $staffAgencyIds, $asLandlord): void {
            if ($propertyId) {
                $q->where($propertyKey, $propertyId);
            }
            if ($propertyIds !== []) {
                $q->whereIn($propertyKey, $propertyIds);
            }
            if (! $isAdmin) {
                $q->whereHas('property', fn (Builder $p) => self::scopeVisibleProperties($p, $userId, $staffAgencyId, $staffAgencyIds));
            }
            if ($asLandlord) {
                BailleurDuBien::restreindreParLeBien($q, $userId);
            }
        };

        $events = collect();

        if (in_array('booking', $types, true)) {
            $events = $events->merge($this->bookings($start, $end, $restrict, $isAdmin, $staffAgencyIds));
        }
        if (in_array('visit', $types, true)) {
            $events = $events->merge($this->visits($start, $end, $restrict, $mine, $userId, $isAdmin, $staffAgencyIds));
        }
        if (in_array('task', $types, true)) {
            $events = $events->merge($this->tasks($start, $end, $mine, $user, $staffAgencyId, $asLandlord));
        }
        if (in_array('lease_event', $types, true)) {
            $events = $events->merge($this->leaseEvents($start, $end, $restrict));
        }
        if (in_array('maintenance', $types, true)) {
            $events = $events->merge($this->maintenance($start, $end, $restrict, $mine, $user, $staffAgencyId, $propertyId, $propertyIds, $assignableAgencyIds, $asLandlord));
        }

        return $events->sortBy('start')->values();
    }

    /**
     * Les biens qu'un non-super-admin voit dans son agenda.
     *
     * TCK-1154 (P86.04) — la branche collaborateur ne vaut que pour un collaborateur `agent` ou
     * `manager`, encore personnel de l'agence du bien (`$staffAgencyIds`), comme
     * `BookingStakeholders::collaborateurs`. Sans condition de rôle, un `viewer` ou un `co_owner`
     * lisait l'agenda d'un bien que `PropertyPolicy` lui refuse.
     *
     * @param  list<int>  $staffAgencyIds  les agences où l'appelant est personnel
     */
    public static function scopeVisibleProperties(Builder $p, int $userId, ?int $staffAgencyId, array $staffAgencyIds = []): void
    {
        $p->where(function (Builder $inner) use ($userId, $staffAgencyId, $staffAgencyIds): void {
            $inner->where('user_id', $userId);
            if ($staffAgencyId !== null) {
                $inner->orWhere('agency_id', $staffAgencyId);
            }
            if ($staffAgencyIds !== []) {
                $inner->orWhere(function (Builder $collab) use ($userId, $staffAgencyIds): void {
                    $collab->whereIn('agency_id', $staffAgencyIds)
                        ->whereHas('collaborators', function (Builder $c) use ($userId): void {
                            $c->where('user_id', $userId)
                                ->whereIn('role', [CollaboratorRole::Agent->value, CollaboratorRole::Manager->value]);
                        });
                });
            }
        });
    }

    /**
     * TCK-2886 — un séjour dit aussi qui séjourne (`customer_name`) et où est le bien
     * (`neighborhood`). Le quartier sort à tout lecteur de l'événement (le bailleur lit celui de son
     * bien) ; le nom du client, au super-admin et au PERSONNEL de l'agence du bien seulement, même
     * règle que `visitor_name` (TCK-2585). Fiche et adresse : chargées en groupe, pas par séjour.
     *
     * @param  list<int>  $staffAgencyIds
     * @return Collection<int, array<string, mixed>>
     */
    private function bookings(Carbon $start, Carbon $end, \Closure $restrict, bool $isAdmin = false, array $staffAgencyIds = []): Collection
    {
        // TCK-2735 (ADR-0102 § 3) — une barre de séjour n'est qu'un séjour : ni candidature ni offre.
        $query = Booking::query()
            ->where('kind', BookingKind::Stay)
            ->whereIn('status', [BookingStatus::Confirmed, BookingStatus::Pending])
            ->whereDate('start_date', '<=', $end)
            ->whereDate('end_date', '>=', $start);
        $restrict($query);

        return $query->with(['property:id,title,slug,agency_id', 'property.address', 'customer:id,first_name,last_name'])->get()->map(fn (Booking $b) => [
            'key' => "booking-{$b->id}",
            'id' => $b->id,
            'type' => 'booking',
            'title' => $b->property?->title ?? __('messages.booking'),
            'start' => $b->start_date instanceof Carbon ? $b->start_date->toDateTimeString() : (string) $b->start_date,
            'end' => $b->end_date instanceof Carbon ? $b->end_date->toDateTimeString() : (string) $b->end_date,
            'status' => $b->status,
            'all_day' => true,
            'reference' => $b->reference_number,
            'property_id' => $b->property_id,
            'property_slug' => $b->property?->slug,
            'resource_url' => "/app/bookings/{$b->id}",
            // TCK-2886 — le quartier du bien, à tout lecteur de l'événement.
            'neighborhood' => $b->property?->address?->neighborhood,
        ] + self::stayer($b, $isAdmin, $staffAgencyIds));
    }

    /**
     * TCK-2886 — le nom du client d'un séjour, pour le personnel de l'agence du bien ; aucune clé
     * pour tout autre lecteur.
     *
     * @param  list<int>  $staffAgencyIds
     * @return array{customer_name?: ?string}
     */
    private static function stayer(Booking $b, bool $isAdmin, array $staffAgencyIds): array
    {
        $agencyId = $b->property?->agency_id;
        if (! $isAdmin && ($agencyId === null || ! in_array((int) $agencyId, $staffAgencyIds, true))) {
            return [];
        }

        $name = $b->customer !== null ? trim($b->customer->first_name.' '.$b->customer->last_name) : '';

        return ['customer_name' => $name !== '' ? $name : null];
    }

    /**
     * TCK-2585 — un événement `visit` dit aussi avec qui et où (`visitor_name`, `address_line`,
     * `neighborhood`), au super-admin et au PERSONNEL de l'agence du bien seulement (`$staffAgencyIds`,
     * déjà bornées à l'agence de l'agenda) : le bailleur et le collaborateur hors personnel gardent
     * l'événement sans ces clés. Le nom est celui de la fiche, à défaut celui saisi.
     *
     * @param  list<int>  $staffAgencyIds
     * @return Collection<int, array<string, mixed>>
     */
    private function visits(Carbon $start, Carbon $end, \Closure $restrict, bool $mine, int $userId, bool $isAdmin = false, array $staffAgencyIds = []): Collection
    {
        $query = PropertyVisit::query()
            ->whereIn('status', [VisitStatus::Scheduled, VisitStatus::Confirmed])
            ->where('scheduled_at', '>=', DayRange::start($start))
            ->where('scheduled_at', '<', DayRange::after($end));
        $restrict($query);
        if ($mine) {
            $query->where('agent_id', $userId);
        }

        // TCK-2886 — le rang de la visite (« 1re visite ») : sa place parmi les visites non annulées
        // du même client sur le même bien, par date puis id, sur tout l'historique (une visite faite
        // avant la fenêtre compte). Une sous-requête corrélée dans la même requête — l'équivalent
        // d'un `row_number()` partitionné, servi par l'index `(property_id, scheduled_at)` au lieu
        // d'une fenêtre calculée sur toute la table ; nul sans client (lu plus bas).
        // TCK-4104 — une ligne nue par visite, le bien, son adresse et la fiche joints : un mois d'agenda d'une agence, c'est
        // des milliers de visites, et quatre modèles chacune coûtaient plus que la base.
        $visites = $query->toBase()->select(array_map(fn (string $c): string => "property_visits.{$c}", [
            'id', 'property_id', 'customer_id', 'status', 'scheduled_at', 'duration_minutes', 'preferred_window', 'visitor_name',
        ]));
        $rows = DB::query()->fromSub($visites, 'property_visits')
            ->leftJoin('properties as bien', fn (JoinClause $j) => $j->on('bien.id', '=', 'property_visits.property_id')->whereNull('bien.deleted_at'))
            ->leftJoin('customers as fiche', fn (JoinClause $j) => $j->on('fiche.id', '=', 'property_visits.customer_id')->whereNull('fiche.deleted_at'))
            ->leftJoinLateral(DB::table('addresses')->whereColumn('addresses.addressable_id', 'bien.id')
                ->where('addresses.addressable_type', (new Property)->getMorphClass())->orderBy('addresses.id')->limit(1)
                ->select(['street', 'neighborhood']), 'adresse')
            ->orderBy('property_visits.id')
            ->select([
                'property_visits.*', 'bien.title', 'bien.slug', 'bien.agency_id', 'fiche.id as fiche_id', 'fiche.first_name', 'fiche.last_name',
                'adresse.street', 'adresse.neighborhood',
            ])
            ->selectSub(
                DB::table('property_visits as earlier')
                    ->selectRaw('count(*)')
                    ->whereColumn('earlier.property_id', 'property_visits.property_id')
                    ->whereColumn('earlier.customer_id', 'property_visits.customer_id')
                    ->where('earlier.status', '!=', VisitStatus::Cancelled->value)
                    ->whereRaw('(earlier.scheduled_at, earlier.id) <= (property_visits.scheduled_at, property_visits.id)'),
                'visit_rank',
            )
            ->get();

        return $rows->map(function (object $v) use ($isAdmin, $staffAgencyIds): array {
            $terrain = self::terrain($v, $isAdmin, $staffAgencyIds);
            $rank = $v->customer_id !== null ? (int) $v->visit_rank : null;
            $startAt = $v->scheduled_at !== null ? new DateTimeImmutable($v->scheduled_at) : null;
            // TCK-3869 — la durée appliquée, celle que la réservation de l'agent compte ; la colonne reste vide.
            $duration = (int) ($v->duration_minutes ?? VisitSchedulingService::DEFAULT_DURATION_MINUTES);
            $endAt = $startAt?->modify("{$duration} minutes");
            $title = $v->title ?? __('messages.visit');
            $status = VisitStatus::from($v->status);

            // TCK-2502 — une visite demandée par tranche, heure pas encore fixée : un événement
            // SUR LA JOURNÉE (son jour à Dakar), la tranche dans le titre. Jamais un rendez-vous
            // minuté au début de tranche — le flux .ics le pousserait dans Google ou Apple Agenda,
            // qui y poseraient leurs propres alertes. Confirmée, l'heure est fixée et la tranche
            // tombe : elle redevient un rendez-vous minuté.
            if ($v->preferred_window !== null && $startAt !== null) {
                $day = $startAt->setTimezone(new DateTimeZone(VisitSchedulingService::TIMEZONE))->format('Y-m-d').' 00:00:00';

                return [
                    'key' => "visit-{$v->id}",
                    'id' => $v->id,
                    'type' => 'visit',
                    'kind' => 'window',
                    'title' => __('calendar.visit_window_title', ['title' => $title, 'window' => __('visits.windows.'.$v->preferred_window)]),
                    // Le titre du bien seul : le flux .ics compose son résumé dans SA langue.
                    'property_title' => $title,
                    'start' => $day,
                    'end' => $day,
                    'status' => $status,
                    'all_day' => true,
                    'preferred_window' => $v->preferred_window,
                    'duration_minutes' => $duration,
                    'property_id' => $v->property_id,
                    'property_slug' => $v->slug,
                    'resource_url' => "/app/visits/{$v->id}",
                    'visit_rank' => $rank,
                ] + $terrain;
            }

            return [
                'key' => "visit-{$v->id}",
                'id' => $v->id,
                'type' => 'visit',
                'title' => $title,
                'start' => $startAt?->format('Y-m-d H:i:s'),
                'end' => $endAt?->format('Y-m-d H:i:s'),
                'status' => $status,
                'all_day' => false,
                'preferred_window' => null,
                'duration_minutes' => $duration,
                'property_id' => $v->property_id,
                'property_slug' => $v->slug,
                'resource_url' => "/app/visits/{$v->id}",
                'visit_rank' => $rank,
            ] + $terrain;
        });
    }

    /**
     * TCK-2585 — le visiteur et l'adresse d'une visite, pour le personnel de l'agence du bien ;
     * aucune clé pour tout autre lecteur.
     *
     * @param  list<int>  $staffAgencyIds
     * @return array{visitor_name?: ?string, address_line?: ?string, neighborhood?: ?string}
     */
    private static function terrain(object $v, bool $isAdmin, array $staffAgencyIds): array
    {
        if (! $isAdmin && ($v->agency_id === null || ! in_array((int) $v->agency_id, $staffAgencyIds, true))) {
            return [];
        }

        $fiche = $v->fiche_id !== null ? trim($v->first_name.' '.$v->last_name) : '';

        return [
            'visitor_name' => $fiche !== '' ? $fiche : $v->visitor_name,
            'address_line' => $v->street,
            'neighborhood' => $v->neighborhood,
        ];
    }

    /**
     * Les tâches personnelles à échéance dans la fenêtre — celles que l'utilisateur a créées ou
     * qui lui sont assignées (`mine` : assignées seulement). Le titre est celui que l'agent a
     * écrit ; la description ne sort pas.
     *
     * TCK-3006 (ADR-0138) — un SOUS-ENSEMBLE de la liste, composé sur elle
     * ({@see TachesLisibles::restreindre()}) : l'agenda n'ajoute pas de règle de lecture, il ne garde
     * que les tâches de l'appelant (ni celles qu'il lit en remplaçant un absent, ni la vue d'équipe),
     * et, sous une agence (le lien, le profil actif), celles dont le parent est absent, hors agence ou
     * dans cette agence (verif-591 passe 2, N2 : un flux n'agrège jamais deux agences). Il recopiait la
     * règle ; la copie ignorait la tâche de remboursement (parent `Booking`).
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function tasks(Carbon $start, Carbon $end, bool $mine, User $user, ?int $staffAgencyId, bool $asLandlord = false): Collection
    {
        $userId = (int) $user->id;
        $query = TachesLisibles::restreindre(Task::query(), $user)
            ->whereNotNull('due_at')
            ->where('due_at', '>=', $start->copy()->startOfDay())
            ->where('due_at', '<=', $end->copy()->endOfDay())
            ->where('status', '!=', TaskStatus::Cancelled->value)
            ->where(fn (Builder $q) => $mine
                ? $q->where('assigned_to_id', $userId)
                : $q->where('assigned_to_id', $userId)->orWhere('created_by_id', $userId));

        if (! $user->agitEnConsole() && $staffAgencyId !== null) {
            TachesLisibles::parentDans($query, [$staffAgencyId]);
        }
        // TCK-3958 (P342.09) — une tâche ne tient à un de ses biens que par son parent : le bien, ou sa réservation.
        if ($asLandlord) {
            $query->whereHasMorph('taskable', [Property::class, Booking::class], function (Builder $parent, string $type) use ($userId): void {
                $parent->withoutGlobalScope(SoftDeletingScope::class);
                $type === Property::class
                    ? BailleurDuBien::restreindre($parent, $userId)
                    : BailleurDuBien::restreindreParLeBien($parent, $userId);
            });
        }

        // TCK-617 (décision du porteur, 2026-11-16) — la tâche d'un parent supprimé en douceur reste à
        // l'agenda (`TachesLisibles` la garde), marquée ; `taskable` ne relit pas le parent supprimé.
        return $query->with('taskable')->get()->map(fn (Task $t) => [
            'key' => "task-{$t->id}",
            'id' => $t->id,
            'type' => 'task',
            'title' => $t->title,
            'start' => $t->due_at?->toDateTimeString(),
            'end' => $t->due_at?->toDateTimeString(),
            'status' => $t->status?->value,
            'all_day' => false,
            'taskable_type' => match ($t->taskable_type) {
                Customer::class => 'customer',
                Property::class => 'property',
                default => null,
            },
            'taskable_id' => $t->taskable_id,
            'parent_deleted' => $t->taskable_type !== null && $t->taskable === null,
            'property_id' => $t->taskable_type === Property::class && $t->taskable !== null ? $t->taskable_id : null,
            'resource_url' => '/app/tasks',
        ]);
    }

    /**
     * La fin et le renouvellement des locations vivantes (jamais d'une vente, TCK-3788), en journée entière. Le titre est celui du bien :
     * ni le nom du locataire ni son téléphone (données d'un tiers).
     *
     * TCK-3949 — le renouvellement est le bail qui en renouvelle un autre, à son premier jour :
     * `leases.renewal_date` n'est écrite par aucune route.
     *
     * @return Collection<int, array<string, mixed>>
     */
    private function leaseEvents(Carbon $start, Carbon $end, \Closure $restrict): Collection
    {
        $query = Lease::query()
            ->locations()
            ->whereIn('status', [LeaseStatus::Active, LeaseStatus::PendingSignature, LeaseStatus::Terminating])
            ->where(function (Builder $q) use ($start, $end) {
                // TCK-4060 — la fin d'un bail en préavis est sa date de sortie.
                $q->whereRaw('('.BauxEnCours::FIN_EFFECTIVE_SQL.') BETWEEN ? AND ?', [$start->toDateString(), $end->toDateString()])
                    ->orWhere(fn (Builder $r) => $r->whereNotNull('renewed_from_lease_id')
                        ->whereBetween('start_date', [$start->toDateString(), $end->toDateString()]));
            });
        $restrict($query);

        $events = collect();
        foreach ($query->with('property:id,title,slug')->get() as $lease) {
            $renouvellement = $lease->renewed_from_lease_id !== null ? $lease->start_date : null;
            foreach (['end' => BauxEnCours::finEffective($lease), 'renewal' => $renouvellement] as $kind => $date) {
                if ($date === null) {
                    continue;
                }
                $day = Carbon::parse($date);
                if ($day->lt($start->copy()->startOfDay()) || $day->gt($end->copy()->endOfDay())) {
                    continue;
                }
                $events->push([
                    'key' => "lease_event-{$lease->id}-{$kind}",
                    'id' => $lease->id,
                    'type' => 'lease_event',
                    'kind' => $kind,
                    'title' => $lease->property?->title ?? $lease->reference_number,
                    'start' => $day->copy()->startOfDay()->toDateTimeString(),
                    'end' => $day->copy()->startOfDay()->toDateTimeString(),
                    'status' => $lease->status?->value,
                    'all_day' => true,
                    'reference' => $lease->reference_number,
                    'property_id' => $lease->property_id,
                    'property_slug' => $lease->property?->slug,
                    'resource_url' => "/app/leases/{$lease->id}",
                ]);
            }
        }

        return $events;
    }

    /**
     * Les interventions planifiées : celles des biens du périmètre, et celles assignées à
     * l'appelant (le prestataire, qui n'a aucun bien).
     *
     * TCK-3006 (ADR-0138) — un SOUS-ENSEMBLE de la liste, composé sur elle
     * ({@see InterventionsLisibles::restreindreDans()} sous l'agence de l'agenda — le lien n'a pas de
     * profil actif) : l'agenda ne montre que les interventions assignées à l'appelant ou celles
     * des biens de son agenda, jamais une que la fiche refuse. La copie de la règle qu'il portait
     * gardait l'agent qui avait saisi un bien de l'agence qu'il a quittée (`properties.user_id`) : la
     * fiche le lui refuse (`BailleurDuBien`).
     *
     * @param  list<int>  $propertyIds
     * @param  list<int>  $staffAgencyIds
     * @return Collection<int, array<string, mixed>>
     */
    private function maintenance(
        Carbon $start,
        Carbon $end,
        \Closure $restrict,
        bool $mine,
        User $user,
        ?int $staffAgencyId,
        ?int $propertyId,
        array $propertyIds,
        array $assignableAgencyIds = [],
        bool $asLandlord = false,
    ): Collection {
        $userId = (int) $user->id;
        $isAdmin = $user->agitEnConsole();
        // L'intervention assignée à l'appelant, dans les agences où il la garde : celles de ses
        // collaborations actives (prestataire), celles où il est personnel.
        $assigned = function (Builder $q) use ($userId, $isAdmin, $assignableAgencyIds): void {
            $q->where('assigned_to', $userId);
            if (! $isAdmin) {
                $q->whereHas('property', fn (Builder $p) => $p->whereIn('agency_id', $assignableAgencyIds));
            }
        };

        $query = ($staffAgencyId === null
            ? InterventionsLisibles::restreindre(MaintenanceRequest::query(), $user)
            : InterventionsLisibles::restreindreDans(MaintenanceRequest::query(), $user, $staffAgencyId))
            ->whereNotNull('scheduled_at')
            ->where('scheduled_at', '>=', DayRange::start($start))
            ->where('scheduled_at', '<', DayRange::after($end))
            ->whereNotIn('status', [
                MaintenanceStatus::Completed->value,
                MaintenanceStatus::Closed->value,
                MaintenanceStatus::Cancelled->value,
                MaintenanceStatus::Rejected->value,
            ]);

        if ($mine) {
            $query->where($assigned);
        }
        // Celle qu'il suit comme agent sur le bien d'un autre n'entre pas par `$assigned`.
        if ($asLandlord) {
            BailleurDuBien::restreindreParLeBien($query, $user);
        }

        if ($isAdmin) {
            $restrict($query);
        } else {
            if ($propertyId) {
                $query->where('property_id', $propertyId);
            }
            if ($propertyIds !== []) {
                $query->whereIn('property_id', $propertyIds);
            }
            $query->where(function (Builder $q) use ($restrict, $assigned): void {
                $q->where($assigned)
                    ->orWhere(fn (Builder $scoped) => $restrict($scoped));
            });
        }

        return $query->with('property:id,title,slug')->get()->map(fn (MaintenanceRequest $m) => [
            'key' => "maintenance-{$m->id}",
            'id' => $m->id,
            'type' => 'maintenance',
            'title' => $m->property?->title ?? $m->title,
            'start' => $m->scheduled_at?->toDateTimeString(),
            'end' => $m->scheduled_at?->toDateTimeString(),
            'status' => $m->status?->value,
            'all_day' => false,
            'property_id' => $m->property_id,
            'property_slug' => $m->property?->slug,
            'resource_url' => "/app/maintenance/{$m->id}",
        ]);
    }
}
