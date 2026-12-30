<?php

namespace App\Services\Messaging;

use App\Models\Booking;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Enums\ConversationStatus;
use App\Models\Enums\ConversationType;
use App\Models\Enums\MessageVisibility;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Property\BailleurDuBien;
use App\Services\Property\PrimaryPropertyContact;
use Illuminate\Contracts\Database\Query\Builder as QueryBuilderContract;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-592 (verif-592, B2) — LA garde d'accès à une conversation : lecture, écriture, liste.
 *
 * La participation seule ne suffit plus pour un fil d'intervention (`maintenance_request_id`) : il
 * faut aussi `MaintenanceRequestPolicy::view`. Un prestataire en pause, en fin de collaboration ou
 * suspendu restait participant — il lisait les messages et les notes vocales du locataire et y
 * écrivait, alors que la fiche lui rendait 403. La contrainte du ticket : « collaboration finie ou
 * profil suspendu = plus d'accès, historique compris ». Juger par la policy de la demande couvre
 * ces trois cas, et ceux qui viendront, sans retirer personne du fil.
 *
 * Passe 2 (N1) : la participation n'est jamais lue seule. Tout lecteur qui part de
 * `conversation_participants` (recherche de messages, export des données, correspondants du
 * sélecteur de contacts) passe par {@see self::participatingQuery()} ; la recherche rendait le
 * texte et l'URL signée des notes vocales d'un fil que la fiche refusait.
 *
 * TCK-886 (P38.05, ADR-0068 § 2) — troisième branche, le **fil de prospect** : une directe qui
 * porte un `property_id`. Le prospect (`created_by`) y garde l'accès d'un participant ; tout autre
 * participant ne l'a que s'il est le contact principal ACTUEL du bien
 * ({@see PrimaryPropertyContact::for()}). Un agent retiré du bien, bloqué ou sorti de l'agence
 * perdait la collaboration mais gardait le fil, numéro du prospect compris.
 *
 * P191.01 (TCK-2019, version étroite décidée par le porteur) — quatrième branche, le **contexte** :
 * un fil rattaché à un bail (`lease_id`) ou à un bien (`property_id`) est refusé au participant qui
 * ne tient plus, dans l'agence de ce bail ou de ce bien, qu'un profil non actif (agent,
 * administrateur ou bailleur suspendu), et qui n'est partie ni au bail (bailleur, locataire) ni au
 * bien (propriétaire). Il n'en est pas retiré (`left_at` reste nul) : réactivé, il retrouve le fil.
 * TCK-2275 (P232.03) : « partie » se juge par `BailleurDuBien` ; l'agent qui a saisi le bien n'en
 * est pas le bailleur.
 *
 * TCK-2960 (ADR-0128 § 2) — cinquième branche, la **salle** d'un bail ou d'une réservation
 * ({@see SallesDuFil}) : participation active ET lecture de l'objet vivant ; pour une réservation, le
 * candidat ou le contact principal actuel. Lecture seule d'un bail fini ou d'une réservation close.
 */
class ConversationAccess
{
    public function allows(User $user, Conversation $conversation): bool
    {
        if ($user->agitEnConsole()) {
            return true;
        }

        // TCK-085 — `left_at != null` : l'utilisateur a quitté le groupe, il n'y a plus accès.
        $isParticipant = $conversation->participants()
            ->where('user_id', $user->id)
            ->wherePivotNull('left_at')
            ->exists();

        return $isParticipant && $this->branchesAllow($user, $conversation);
    }

    /**
     * TCK-2965 (ADR-0128 § 6) — LE point de filtre des notes d'équipe : restreint une requête sur
     * `messages` à ce que `$lecteur` lit, `visibility = all OR <il lit les notes de ce fil>`
     * ({@see EquipeDuFil}). Tout chemin qui lit des messages pour un lecteur passe par ici : la page du
     * fil (`before_id`, `after_id`), les non-lus de la liste, `markAsUnread`, la recherche (défense en
     * profondeur derrière le filtre du moteur). Dans la requête SQL, jamais sur la collection : une page
     * garde sa taille et son `has_more`.
     *
     * `$fil` : la requête ne porte que ce fil, et la règle se juge une fois en PHP
     * ({@see EquipeDuFil::litLesNotes()}). Sans lui, elle se pose par fil, en SQL. Colonnes qualifiées
     * `messages.` dans UN `where` groupé, comme {@see NonLus} : elle tient sous `withCount`, `whereHas`
     * et `Message::query()`.
     *
     * @template T of QueryBuilderContract
     *
     * @param  T  $messages
     * @return T
     */
    public function messagesLisiblesPar(User $lecteur, QueryBuilderContract $messages, ?Conversation $fil = null): QueryBuilderContract
    {
        if ($fil !== null) {
            return EquipeDuFil::litLesNotes($lecteur, $fil)
                ? $messages
                : $messages->where('messages.visibility', MessageVisibility::All->value);
        }

        $fils = EquipeDuFil::filsOuLesNotesSeLisent($lecteur);
        if ($fils === null) {
            return $messages;
        }

        return $messages->where(fn ($q) => $q
            ->where('messages.visibility', MessageVisibility::All->value)
            ->orWhereIn('messages.conversation_id', $fils));
    }

    /**
     * TCK-2965 — l'archive des données d'un titulaire (`DataExportBuilder`) : ses notes d'équipe à lui
     * (il en est l'auteur), jamais celle d'un autre. Un client n'en a écrit aucune, son export n'en porte
     * donc aucune. Hors requête HTTP du titulaire (job), sans profil actif à juger : la seule règle
     * d'auteur.
     *
     * @template T of QueryBuilderContract
     *
     * @param  T  $messages
     * @return T
     */
    public function messagesExportablesDe(User $titulaire, QueryBuilderContract $messages): QueryBuilderContract
    {
        return $messages->where(fn ($q) => $q
            ->where('messages.visibility', MessageVisibility::All->value)
            ->orWhere('messages.sender_id', $titulaire->id));
    }

    /**
     * P248.01 (TCK-2374) — ÉCRIRE dans le fil : la garde de lecture, et, pour un fil d'intervention,
     * `MaintenanceRequestPolicy::contribute`. Le demandeur dont le bail du bien a pris fin lit encore
     * le fil et n'y écrit plus (ADR-0031, amendement du 2026-10-25, P248.01).
     */
    public function allowsWriting(User $user, Conversation $conversation): bool
    {
        if (! $this->allows($user, $conversation)) {
            return false;
        }

        // TCK-2957 (ADR-0128 § 1) — un fil `closed` (son objet est supprimé, `FermeLeFilDeSonObjet`)
        // n'accepte plus d'écriture, de personne ; sa lecture ne change pas.
        if ($conversation->status === ConversationStatus::Closed) {
            return false;
        }

        // TCK-2960 (ADR-0128 § 2) — la salle d'un bail fini (`expired`, `terminated`, `renewed`) ou d'une
        // réservation close sans avoir eu lieu (`rejected`, `cancelled`, `expired`) se lit, ne s'écrit plus,
        // pour personne : `draft`, `pending_signature` et `completed` restent ouverts.
        if (SallesDuFil::enLectureSeule($conversation)) {
            return false;
        }

        if ($user->agitEnConsole()) {
            return true;
        }

        // TCK-2753 (q1 de la contre-vérification ; décision de team-lead du 2026-11-13, en attente
        // du porteur) — le bailleur parti ou suspendu lit le fil de son bail, il n'y écrit plus.
        if (! $this->contextAllowsWriting($user, $conversation)) {
            return false;
        }

        if ($conversation->maintenance_request_id === null) {
            return true;
        }

        $request = $conversation->maintenanceRequest;

        return $request !== null && $user->can('contribute', $request);
    }

    /**
     * Les branches propres à un type de fil, sans la participation : ce que filtre aussi
     * `NotifyNewMessageJob`, dont les destinataires sont déjà des participants actifs.
     */
    public function branchesAllow(User $user, Conversation $conversation): bool
    {
        return $this->maintenanceAllows($user, $conversation)
            && $this->prospectAllows($user, $conversation)
            && $this->contextAllows($user, $conversation)
            // TCK-2960 — la branche « salle ».
            && $this->salleAllows($user, $conversation);
    }

    /**
     * TCK-2960 (ADR-0128 § 2) — la branche « salle » seule : vrai pour tout fil qui n'en est pas une.
     * Une salle se lit si son objet est VIVANT (un bail ou une réservation supprimés la rendent
     * illisible) et lisible par `$user` (`SujetsDuFil::peutLire`, la politique de l'objet) ; pour une
     * réservation, il faut en plus être le candidat ou le contact principal ACTUEL du bien (la règle de
     * {@see self::prospectAllows()}, étendue) : l'ancien contact perd la salle dès le changement.
     */
    public function salleAllows(User $user, Conversation $conversation): bool
    {
        if (! SallesDuFil::estUneSalle($conversation)) {
            return true;
        }

        $objet = SallesDuFil::objetDeLaSalle($conversation);
        if ($objet === null || ! SujetsDuFil::peutLire($user, $objet)) {
            return false;
        }

        return ! $objet instanceof Booking || SallesDuFil::candidatOuContactActuel($user, $objet);
    }

    /** La branche « contexte » seule (P191.01) : vrai pour tout fil sans bail ni bien. */
    public function contextAllows(User $user, Conversation $conversation): bool
    {
        $contexte = $this->contexteSansProfilActif($user, $conversation);
        if ($contexte === null) {
            return true;
        }
        [$lease, $property] = $contexte;

        // TCK-2275 (P232.03 ; ADR-0031, amendement du 2026-10-25, D1) — « partie » au bail ou au bien
        // selon `BailleurDuBien` : l'agent suspendu qui les a saisis n'en est pas le bailleur.
        return BailleurDuBien::est($user, $lease?->landlord_id, $lease?->agency_id, $lease)
            || BailleurDuBien::est($user, $property?->user_id, $property?->agency_id, $property)
            || $this->estLocataire($user, $lease);
    }

    /**
     * TCK-2753 (q1) — ÉCRIRE dans un fil de bail ou de bien, pour qui n'y tient plus qu'un profil non
     * actif : le locataire seul. Le bailleur parti ou suspendu y garde la lecture
     * ({@see self::contextAllows()}), comme il garde celle de ses baux (ADR-0108 § 5,
     * `HasProfiles::isBlockedOwnerAt()`), et n'y écrit plus. Vrai pour tout fil sans bail ni bien,
     * et pour qui tient un profil actif dans l'agence du fil.
     */
    public function contextAllowsWriting(User $user, Conversation $conversation): bool
    {
        $contexte = $this->contexteSansProfilActif($user, $conversation);

        return $contexte === null || $this->estLocataire($user, $contexte[0]);
    }

    /**
     * Le bail et le bien du fil quand `$user` ne tient, dans leur agence, qu'un profil non actif ;
     * `null` pour un fil sans bail ni bien, ou pour qui y tient un profil actif.
     *
     * @return array{0: ?object, 1: ?object}|null
     */
    private function contexteSansProfilActif(User $user, Conversation $conversation): ?array
    {
        if ($conversation->lease_id === null && $conversation->property_id === null) {
            return null;
        }

        $lease = $conversation->lease_id !== null
            ? DB::table('leases')->where('id', $conversation->lease_id)->first(['agency_id', 'landlord_id', 'tenant_id', 'held_by_agency'])
            : null;
        $property = $conversation->property_id !== null
            ? DB::table('properties')->where('id', $conversation->property_id)->first(['agency_id', 'user_id', 'held_by_agency'])
            : null;

        $agencyIds = array_values(array_filter([$lease?->agency_id, $property?->agency_id], fn ($id) => $id !== null));
        if (array_intersect($agencyIds, $this->inactiveOnlyAgencyIds($user)) === []) {
            return null;
        }

        return [$lease, $property];
    }

    private function estLocataire(User $user, ?object $lease): bool
    {
        return $lease?->tenant_id !== null
            && DB::table('customers')->where('id', $lease->tenant_id)->where('user_id', $user->id)->exists();
    }

    /**
     * TCK-2753 (S2 de la contre-vérification) — les agences où `$user` est un bailleur PARTI ou
     * SUSPENDU ({@see OwnerProfileStatus::sansEcriture()}) sans y tenir aucun profil actif. Il n'y
     * ouvre plus de fil et n'y ajoute plus personne ({@see MessagingReach::query()}), comme il n'écrit
     * plus dans le fil de son bail ({@see self::contextAllowsWriting()}). Restreint aux bailleurs : un
     * agent ou un administrateur suspendu relève de sa propre règle (P191.01).
     *
     * @return list<int>
     */
    public function agencesFermeesAuBailleur(User $user): array
    {
        $sansEcriture = OwnerProfile::query()
            ->where('user_id', $user->id)
            ->whereIn('status', OwnerProfileStatus::valeursSansEcriture())
            ->pluck('agency_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        return $sansEcriture === [] ? [] : array_values(array_intersect($this->inactiveOnlyAgencyIds($user), $sansEcriture));
    }

    /**
     * TCK-2753 (r1 de la vérification de 8d4d0f5f9) — LA règle des contextes fermés au bailleur
     * parti ou suspendu, écrite une seule fois : un bail ou un bien d'une agence de
     * {@see self::agencesFermeesAuBailleur()} ne se rattache plus à un fil, sauf le bail dont
     * `$user` est le LOCATAIRE (la règle de `MessagingReach::filsFermes()`).
     *
     * Elle restreint une requête : les listes de contextes du groupe
     * (`ConversationContextController`) la posent telle quelle, et {@see self::contexteFerme()}, que la
     * création d'un fil appelle (`GuardsConversationScope::guardContext()`), la rejoue sur la seule
     * ligne jugée. La liste ne propose donc que ce que la création accepte, par construction.
     *
     * @param  Builder<Lease>|Builder<Property>  $query
     * @param  list<int>|null  $fermees  {@see self::agencesFermeesAuBailleur()}, déjà calculé
     */
    public function restreindreAuxContextesOuverts(Builder $query, User $user, ?array $fermees = null): void
    {
        $fermees ??= $this->agencesFermeesAuBailleur($user);
        if ($fermees === []) {
            return;
        }

        $model = $query->getModel();
        $table = $model->getTable();
        $query->where(function (Builder $q) use ($model, $table, $fermees, $user) {
            $q->whereNull("{$table}.agency_id")->orWhereNotIn("{$table}.agency_id", $fermees);
            if ($model instanceof Lease) {
                $q->orWhereHas('tenant', fn (Builder $t) => $t->where('user_id', $user->id));
            }
        });
    }

    /**
     * Le bail ou le bien est-il fermé à `$user` ? {@see self::restreindreAuxContextesOuverts()} jugé
     * sur cette seule ligne.
     *
     * @param  list<int>|null  $fermees
     */
    public function contexteFerme(User $user, Lease|Property $model, ?array $fermees = null): bool
    {
        $fermees ??= $this->agencesFermeesAuBailleur($user);
        if ($fermees === []) {
            return false;
        }

        $query = $model->newQuery()->withTrashed()->whereKey($model->getKey());
        $this->restreindreAuxContextesOuverts($query, $user, $fermees);

        return ! $query->exists();
    }

    /**
     * Les agences où `$user` tient un profil d'agent, d'administrateur ou de bailleur, mais aucun
     * d'actif : un membre suspendu (`TeamMemberSuspensionService`), pas un membre actif qui garde
     * par ailleurs un profil ancien.
     *
     * @return list<int>
     */
    private function inactiveOnlyAgencyIds(User $user): array
    {
        $held = [];
        $active = [];
        foreach ([AgentProfile::class, AgencyAdminProfile::class, OwnerProfile::class] as $class) {
            $held = [...$held, ...$class::query()->where('user_id', $user->id)->pluck('agency_id')->all()];
            $active = [...$active, ...$class::query()->where('user_id', $user->id)->active()->pluck('agency_id')->all()];
        }

        return array_values(array_map('intval', array_diff(array_unique($held), $active)));
    }

    /** La branche « fil de prospect » seule : vrai pour tout fil qui n'en est pas un. */
    public function prospectAllows(User $user, Conversation $conversation): bool
    {
        if (! self::isProspectThread($conversation) || (int) $conversation->created_by === (int) $user->id) {
            return true;
        }

        $property = Property::withTrashed()->with(PrimaryPropertyContact::eagerLoads())->find($conversation->property_id);

        return $property !== null && PrimaryPropertyContact::for($property)?->id === $user->id;
    }

    /** ADR-0068 § 1 — une directe rattachée à un bien. */
    public static function isProspectThread(Conversation $conversation): bool
    {
        return $conversation->type === ConversationType::Direct && $conversation->property_id !== null;
    }

    /** La branche « intervention » seule : vrai pour tout fil qui n'en porte pas. */
    public function maintenanceAllows(User $user, Conversation $conversation): bool
    {
        if ($conversation->maintenance_request_id === null) {
            return true;
        }

        $request = $conversation->maintenanceRequest;

        return $request !== null && $user->can('view', $request);
    }

    /**
     * La même règle pour une liste : les fils d'intervention ne restent que si la demande est
     * visible (`MaintenanceRequest::scopeVisibleTo`, aligné sur `view`).
     *
     * @param  Builder<Conversation>  $query
     * @return Builder<Conversation>
     */
    public function constrainListing(Builder $query, User $user): Builder
    {
        if ($user->agitEnConsole()) {
            return $query;
        }

        $query->where(fn (Builder $q) => $q
            ->whereNull('conversations.maintenance_request_id')
            ->orWhereIn('conversations.maintenance_request_id', MaintenanceRequest::query()->visibleTo($user)->select('maintenance_requests.id')));

        // TCK-886 — la branche « fil de prospect ». La règle du contact principal se juge en PHP
        // (`PrimaryPropertyContact`, une requête par agent examiné) : elle ne s'écrit pas en SQL.
        // On la juge donc sur les seuls biens des fils de prospect où `$user` répond, puis on
        // remet la liste des biens qu'il sert encore dans la requête.
        $answered = $this->answeredPropertyIds($user);

        $query->where(fn (Builder $q) => $q
            ->where('conversations.type', '!=', ConversationType::Direct->value)
            ->orWhereNull('conversations.property_id')
            ->orWhere('conversations.created_by', $user->id)
            ->orWhereIn('conversations.property_id', $answered));

        // TCK-2960 (ADR-0128 § 2) — la branche « salle » : une salle de bail ne reste que si le bail est
        // lisible (`Lease::scopeVisibleTo`, aligné sur `LeasePolicy::view`, supprimés exclus) ; une salle
        // de réservation, que si la réservation l'est ET que `$user` en est le candidat ou le contact
        // principal actuel — jugé en PHP, sur les seules salles où il participe (`answeredPropertyIds`).
        $reservations = $this->reservationsLisiblesEnSalle($user);
        $query->where(fn (Builder $q) => $q
            ->whereNotIn('conversations.type', SallesDuFil::typesDeFil())
            ->orWhere(fn (Builder $s) => $s
                ->where('conversations.type', ConversationType::Lease->value)
                ->where('conversations.subject_type', 'lease')
                ->whereIn('conversations.subject_id', Lease::query()->visibleTo($user)->select('leases.id')))
            ->orWhere(fn (Builder $s) => $s
                ->where('conversations.type', ConversationType::Booking->value)
                ->where('conversations.subject_type', 'booking')
                ->whereIn('conversations.subject_id', $reservations)));

        return $this->constrainContext($query, $user);
    }

    /**
     * TCK-2960 — les réservations dont `$user` lit la salle, parmi celles des salles où il participe
     * (départs compris : la participation se juge à côté). Une requête de salles, puis, s'il y en a,
     * une des réservations avec leur bien et ce que le contact principal lit.
     *
     * @return list<int>
     */
    private function reservationsLisiblesEnSalle(User $user): array
    {
        $ids = Conversation::query()
            ->where('type', ConversationType::Booking->value)
            ->where('subject_type', 'booking')
            ->whereIn('id', ConversationParticipant::query()->where('user_id', $user->id)->select('conversation_id'))
            ->distinct()
            ->pluck('subject_id');

        if ($ids->isEmpty()) {
            return [];
        }

        return Booking::query()
            ->whereKey($ids->all())
            ->with(['customer', 'property' => fn ($q) => $q->with(PrimaryPropertyContact::eagerLoads())])
            ->get()
            ->filter(fn (Booking $b) => SujetsDuFil::peutLire($user, $b) && SallesDuFil::candidatOuContactActuel($user, $b))
            ->map(fn (Booking $b) => (int) $b->id)
            ->values()
            ->all();
    }

    /**
     * P191.01 — la branche « contexte » pour une liste : hors des fils dont le bail ou le bien relève
     * d'une agence où `$user` n'a plus de profil actif, sauf s'il est partie au bail ou au bien. Sans
     * telle agence (le cas courant), la requête n'est pas touchée.
     *
     * @param  Builder<Conversation>  $query
     * @return Builder<Conversation>
     */
    private function constrainContext(Builder $query, User $user): Builder
    {
        $agencies = $this->inactiveOnlyAgencyIds($user);
        if ($agencies === []) {
            return $query;
        }

        $leasesInAgencies = DB::table('leases')->whereIn('agency_id', $agencies)->select('id');
        $propertiesInAgencies = DB::table('properties')->whereIn('agency_id', $agencies)->select('id');
        // TCK-2275 (P232.03) — partie selon `BailleurDuBien`, comme `contextAllows` ; supprimés
        // compris, comme la lecture de `DB::table` qu'elles remplacent.
        $leasesOfParty = Lease::withTrashed()->where(fn ($q) => $q
            ->where(fn ($b) => BailleurDuBien::restreindre($b, $user, 'landlord_id'))
            ->orWhereIn('tenant_id', DB::table('customers')->where('user_id', $user->id)->select('id')))
            ->select('id');
        $propertiesOfParty = BailleurDuBien::restreindre(Property::withTrashed(), $user)->select('id');

        return $query->whereNot(fn (Builder $q) => $q
            ->where(fn (Builder $c) => $c
                ->where(fn (Builder $l) => $l->whereNotNull('conversations.lease_id')->whereIn('conversations.lease_id', $leasesInAgencies))
                ->orWhere(fn (Builder $p) => $p->whereNotNull('conversations.property_id')->whereIn('conversations.property_id', $propertiesInAgencies)))
            ->where(fn (Builder $l) => $l->whereNull('conversations.lease_id')->orWhereNotIn('conversations.lease_id', $leasesOfParty))
            ->where(fn (Builder $p) => $p->whereNull('conversations.property_id')->orWhereNotIn('conversations.property_id', $propertiesOfParty)));
    }

    /**
     * Les biens dont `$user` est le contact principal, parmi ceux des fils de prospect où il est
     * participant sans en être le prospect.
     *
     * @return list<int>
     */
    private function answeredPropertyIds(User $user): array
    {
        $propertyIds = Conversation::query()
            ->where('type', ConversationType::Direct->value)
            ->whereNotNull('property_id')
            ->where('created_by', '!=', $user->id)
            ->whereIn('id', ConversationParticipant::query()->where('user_id', $user->id)->select('conversation_id'))
            ->distinct()
            ->pluck('property_id');

        if ($propertyIds->isEmpty()) {
            return [];
        }

        return Property::withTrashed()
            ->with(PrimaryPropertyContact::eagerLoads())
            ->whereKey($propertyIds->all())
            ->get()
            ->filter(fn (Property $property) => PrimaryPropertyContact::for($property)?->id === $user->id)
            ->map(fn (Property $property) => (int) $property->id)
            ->values()
            ->all();
    }

    /**
     * TCK-2955 (ADR-0129 § 2) — les destinataires de `boite.updated` pour un fil : ses participants
     * ACTIFS (`left_at` nul, la participation de {@see self::participatingQuery()}), en une requête.
     * Un ancien participant n'en est pas : il ne reçoit rien des messages suivants.
     *
     * Les branches de lecture (intervention, prospect, contexte) ne sont PAS rejugées ici, une par
     * personne : le signal ne porte aucune donnée (ADR-0129 § 1), et la relecture de la liste par
     * `GET /api/conversations` applique, elle, `constrainListing()`.
     *
     * @return list<int>
     */
    public static function idsDesParticipantsActifs(int $conversationId): array
    {
        return ConversationParticipant::query()
            ->where('conversation_id', $conversationId)
            ->whereNull('left_at')
            ->orderBy('user_id')
            ->pluck('user_id')
            ->map(fn ($id): int => (int) $id)
            ->all();
    }

    /**
     * Les fils dont `$user` est participant ET qu'il peut lire, par la règle de la liste.
     *
     * @param  bool  $activeOnly  false : compte aussi les fils quittés (`left_at`), pour les
     *                            lecteurs qui les comptaient déjà (export, correspondants).
     * @return Builder<Conversation>
     */
    public function participatingQuery(User $user, bool $activeOnly = true): Builder
    {
        return $this->constrainListing(
            Conversation::query()->whereIn('conversations.id', ConversationParticipant::query()
                ->where('user_id', $user->id)
                ->when($activeOnly, fn ($q) => $q->whereNull('left_at'))
                ->select('conversation_id')),
            $user,
        );
    }
}
