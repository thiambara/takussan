<?php

namespace App\Services\Messaging;

use App\Models\Conversation;
use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\MessageType;
use App\Models\Enums\UserStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Query\Builder as QueryBuilder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-565 — **qui un utilisateur peut-il faire entrer dans une conversation de groupe ?**
 *
 * Une seule règle, trois usages :
 *
 *  - `GET /api/conversations/contacts` la LISTE pour un NOUVEAU groupe, et
 *    `GET /api/conversations/{conversation}/contacts` pour un groupe EXISTANT — les deux sources
 *    du sélecteur par nom du front ;
 *  - `CreateGroupConversationRequest` l'APPLIQUE à la création d'un groupe, et
 *    `StoreConversationRequest` à celle d'une conversation DIRECTE (réparation 2 : sans elle, une
 *    directe faisait de n'importe quel inconnu un correspondant — règle 1 —, donc un contact que
 *    le groupe acceptait ensuite ; les deux passent par `GuardsConversationScope`) ;
 *  - `AddParticipantsRequest` l'applique à l'ajout d'un participant, AVEC la conversation : c'est
 *    elle qui ajoute la règle 4 ci-dessous, et le sélecteur la reçoit par la même méthode.
 *
 * ⚠️ **Les trois doivent lire la MÊME règle, et c'est la raison d'être de cette classe.** Un
 * sélecteur qui proposerait une personne que le serveur refuse ensuite, ou un serveur qui
 * accepterait une personne que le sélecteur ne montre pas, reproduirait sous une autre forme le
 * défaut que le retour testeur du 2026-09-23 relevait (M12, M13) : l'utilisateur ne peut pas
 * savoir d'avance qui il a le droit d'inviter.
 *
 * Avant TCK-565, la règle n'existait que dans `AddParticipantsRequest::candidateInScope()`, sous
 * forme d'un test par candidat — impossible à LISTER. La création de groupe, elle, n'en appliquait
 * aucune, malgré un docblock qui affirmait le contraire.
 *
 * Est joignable (union, jamais l'acteur lui-même, jamais un compte supprimé ni un compte
 * `blocked` ou `deleted`, qui n'ouvrent aucune session — TCK-972) :
 *
 *  1. **un correspondant** — quelqu'un avec qui l'acteur partage déjà une conversation. Un
 *     participant RETIRÉ d'un fil par un administrateur n'en est plus un, dans les deux sens ;
 *     un départ volontaire garde la relation (P51.02) ;
 *  2. **un lien CRM** (`user_customer_relationships`) — les deux comptes sont rattachés à une même
 *     fiche client, OU l'un est rattaché à la fiche dont l'autre est le client (`customers.user_id`) :
 *     un propriétaire joint son locataire, et le locataire son propriétaire. Sur une fiche D'AGENCE,
 *     un rattachement ne compte que pour qui a encore un profil (de tout statut) dans l'agence de la
 *     fiche (TCK-1713, P153.06) : le référent retiré de l'agence ne représente plus le client.
 *     Une fiche SUPPRIMÉE (`customers.deleted_at`) ne relie plus personne, dans aucun des trois
 *     sens (P223.02, TCK-2295, ADR-0031, amendement du 2026-10-25, D4) : `CustomerController::destroy`
 *     la supprime en douceur sans toucher à ses rattachements. Les fils déjà ouverts restent, par
 *     la règle 1 ;
 *  3. **l'agence active de l'acteur** (principe n°2 : l'agence est la frontière) :
 *     - son **équipe** (agents, administrateurs) est joignable par tout membre de l'agence ;
 *     - ses **propriétaires** ne le sont que par l'équipe. Un propriétaire n'a pas à découvrir
 *       les autres clients de l'agence dans un sélecteur. C'est plus strict que l'ancienne
 *       comparaison `agency_id === agency_id` de `candidateInScope()`, qui laissait un
 *       propriétaire inviter un autre propriétaire de la même agence ; resserré délibérément ;
 *  4. **pour une conversation existante seulement : l'équipe de l'agence de son bien** (ou du bien
 *     de son bail). C'était la règle propre d'`AddParticipantsRequest` ; elle vit ici pour que le
 *     sélecteur la LISTE aussi, au lieu que le serveur accepte des personnes qu'il ne montre pas.
 *     Resserrée comme la règle 3 : l'équipe, pas les autres clients de cette agence.
 *  5. **l'agent de son bail** (TCK-2851) — l'agent attribué d'un bail en cours dont l'acteur est le
 *     locataire, tant qu'il est de l'équipe active de l'agence du bail.
 *
 * **Seuls les profils ACTIFS comptent** (règles 3 et 4, des deux côtés) : un profil `draft` est une
 * invitation pas encore acceptée, un profil `suspended` ou `inactive` n'agit plus pour l'agence.
 * `isAgentAt()` ignore le statut — c'est la convention du dépôt pour l'autorisation, pas une
 * raison de proposer dans un sélecteur quelqu'un qui n'est pas (ou plus) dans l'équipe.
 *
 * ⚠️ **La conversation en cours compte comme une relation** (règle 1). Une version précédente
 * l'excluait à l'ajout de participants, mais pas dans la liste : le sélecteur proposait une
 * personne qui avait quitté le groupe, et le serveur la refusait (relevé du vérificateur,
 * 2026-09-23). La ré-invitation d'un ancien membre est un chemin prévu
 * (`GroupConversationService::addParticipants`, « Re-invite path ») : c'est l'exclusion qui était
 * fausse, pas la liste.
 *
 * L'agence est `User::$agency_id`, c'est-à-dire le profil actif de la requête, ou l'agence unique
 * de l'utilisateur. Un compte présent dans plusieurs agences sans profil actif n'a pas d'agence :
 * la règle 3 ne lui ouvre alors rien, plutôt que de choisir une agence à sa place.
 */
class MessagingReach
{
    /**
     * Les utilisateurs joignables par `$actor`, en requête Eloquent composable (filtres, tri,
     * pagination, `HasQueryBuilder`).
     *
     * @param  Conversation|null  $conversation  le groupe EXISTANT qu'on complète : il ajoute la
     *                                           règle 4 (l'équipe de l'agence de son bien).
     * @return Builder<User>
     */
    public function query(User $actor, ?Conversation $conversation = null): Builder
    {
        $agencyId = $actor->agency_id;
        // TCK-587 — le prédicat unique du personnel (ADR-0031 §1) ; ce fichier en portait sa propre
        // copie, sans les délégations.
        $actorIsStaff = $agencyId !== null && $actor->staffAgencyId() === (int) $agencyId;
        $contextAgencyId = $conversation !== null ? $this->contextAgencyId($conversation) : null;
        // TCK-2753 (S2) — les agences dont l'acteur est un bailleur parti ou suspendu : rien de ce qui
        // l'y relie ne lui ouvre plus personne (fils de bail ou de bien, fiches de l'agence, équipe du
        // groupe qu'il complète), sauf ce qu'il y tient comme LOCATAIRE. Ses autres agences ne changent pas.
        $fermees = app(ConversationAccess::class)->agencesFermeesAuBailleur($actor);

        return User::query()
            ->whereKeyNot($actor->getKey())
            // TCK-972 (P51.01) — un compte `blocked` ou `deleted` n'ouvre aucune session
            // (`User::canOpenSession()`, TCK-589) : il ne lirait jamais le fil où on l'ajoute.
            // `inactive` reste joignable : c'est un compte qui n'a pas encore servi.
            ->whereNotIn('users.status', [UserStatus::Blocked->value, UserStatus::Deleted->value])
            ->where(function (Builder $reach) use ($actor, $agencyId, $actorIsStaff, $contextAgencyId, $conversation, $fermees) {
                // 1. Correspondants. TCK-592 (passe 2, N1) — par les seuls fils que la garde de
                //    conversation lui ouvre : un fil d'intervention fermé ne garde pas le contact.
                //    P51.02 — un participant RETIRÉ par un administrateur perd la relation née du
                //    fil, dans les deux sens : le fil ne compte plus pour lui, ni lui pour les autres.
                //    Seule exception : il reste proposé pour le groupe même qu'on complète, la
                //    ré-invitation par un administrateur restant étant un chemin prévu.
                $reach->whereIn('users.id', function (QueryBuilder $sub) use ($actor, $conversation, $fermees) {
                    $sub->select('cpb.user_id')
                        ->from('conversation_participants as cpb')
                        ->whereIn('cpb.conversation_id', app(ConversationAccess::class)
                            ->participatingQuery($actor, activeOnly: false)
                            // TCK-2960 (ADR-0128 § 2) — une SALLE ne fait de personne un correspondant :
                            // ses membres y sont mis par l'objet, pas choisis. Les parties d'un bail se
                            // joignent par leurs propres règles (2 et 5 : la règle 5 borne l'agent aux
                            // baux EN COURS, qu'une salle de bail fini ou brouillon contournerait).
                            ->whereNotIn('conversations.type', SallesDuFil::typesDeFil())
                            ->select('conversations.id'))
                        ->when($fermees !== [], fn (QueryBuilder $q) => $q->whereNotIn(
                            'cpb.conversation_id',
                            fn (QueryBuilder $c) => $this->filsFermes($c, $actor, $fermees),
                        ))
                        ->whereNotExists(fn (QueryBuilder $moi) => $this->removedByAdmin(
                            $moi->from('conversation_participants as cpa')
                                ->whereColumn('cpa.conversation_id', 'cpb.conversation_id')
                                ->where('cpa.user_id', $actor->id),
                            'cpa',
                        ))
                        ->where(fn (QueryBuilder $lui) => $lui
                            ->whereNotExists(fn (QueryBuilder $retire) => $this->removedByAdmin(
                                $retire->from('conversation_participants as cpr')
                                    ->whereColumn('cpr.id', 'cpb.id'),
                                'cpr',
                            ))
                            ->when($conversation !== null, fn (QueryBuilder $q) => $q
                                ->orWhere('cpb.conversation_id', $conversation->getKey())));
                });

                // 2. Lien CRM, dans les trois sens où une fiche client relie deux comptes. TCK-1713
                //    (P153.06) — un rattachement à une fiche D'AGENCE ne compte que pour qui a encore
                //    un profil dans l'agence de la fiche (`liveAttachment`) : l'agent retiré ne joint
                //    plus les clients dont il était référent, ni eux lui. P223.02 (TCK-2295) — une fiche
                //    supprimée ne relie plus personne (`deleted_at IS NULL` sur les trois jointures).
                //    a. une même fiche rattachée aux deux (le propriétaire et l'agent d'un client) ;
                $reach->orWhereIn('users.id', function (QueryBuilder $sub) use ($actor, $fermees) {
                    $sub->select('ucrb.user_id')
                        ->from('user_customer_relationships as ucra')
                        ->join('user_customer_relationships as ucrb', 'ucra.customer_id', '=', 'ucrb.customer_id')
                        ->join('customers as ca', 'ca.id', '=', 'ucra.customer_id')
                        ->whereNull('ca.deleted_at')
                        ->where('ucra.user_id', $actor->id);
                    $this->horsDesAgencesFermees($sub, 'ca.agency_id', $fermees);
                    $this->liveAttachment($sub, 'ucra.user_id', 'ca.agency_id');
                    $this->liveAttachment($sub, 'ucrb.user_id', 'ca.agency_id');
                });
                //    b. le compte du client d'une fiche à laquelle l'acteur est rattaché ;
                $reach->orWhereIn('users.id', fn (QueryBuilder $sub) => $this->clientsOf($sub, $actor, $fermees));
                //    c. et, en retour, ceux qui sont rattachés à la fiche qui représente l'acteur.
                $reach->orWhereIn('users.id', function (QueryBuilder $sub) use ($actor) {
                    $sub->select('ucr.user_id')
                        ->from('user_customer_relationships as ucr')
                        ->join('customers as c', 'c.id', '=', 'ucr.customer_id')
                        ->whereNull('c.deleted_at')
                        ->where('c.user_id', $actor->id);
                    $this->liveAttachment($sub, 'ucr.user_id', 'c.agency_id');
                });

                // 3. L'agence active.
                // TCK-2753 (S2) — jamais une agence de `$fermees` : le profil parti ou suspendu ne se
                // désigne pas (`X-Profile-Id` → 403) et ne se résout jamais en profil actif.
                if ($agencyId !== null) {
                    $this->orTeamOf($reach, $agencyId);

                    if ($actorIsStaff) {
                        $reach->orWhereHas('ownerProfiles', fn (Builder $p) => $p->active()->where('agency_id', $agencyId));
                    }
                }

                // 4. L'équipe de l'agence du bien de la conversation qu'on complète.
                if ($contextAgencyId !== null && $contextAgencyId !== $agencyId && ! in_array($contextAgencyId, $fermees, true)) {
                    $this->orTeamOf($reach, $contextAgencyId);
                }

                // 5. TCK-2851 — l'agent de son bail : l'agent attribué (`leases.agent_id`) d'un bail EN
                //    COURS dont l'acteur est le locataire (fiche non supprimée), tant qu'il est de
                //    l'équipe ACTIVE de l'agence du bail. Un locataire n'a pas de profil dans l'agence :
                //    la règle 3 ne lui ouvre rien, et la carte « Mon logement » lui propose d'écrire.
                $reach->orWhereIn('users.id', fn (QueryBuilder $sub) => $this->agentsDesBauxDe($sub, $actor));
            });
    }

    /**
     * Règle 2b — les comptes clients des fiches auxquelles `$actor` est rattaché (référent, bailleur
     * du locataire). TCK-2745 — {@see MessagingRelation} y lit la relation `client` : une seule
     * écriture de la règle, pour que l'étiquette ne dise jamais « client » de quelqu'un que la règle
     * ne relie pas.
     *
     * @param  list<int>  $fermees  {@see ConversationAccess::agencesFermeesAuBailleur()}
     */
    public function clientsOf(QueryBuilder $sub, User $actor, array $fermees): QueryBuilder
    {
        $sub->select('c.user_id')
            ->from('user_customer_relationships as ucr')
            ->join('customers as c', 'c.id', '=', 'ucr.customer_id')
            ->whereNull('c.deleted_at')
            ->where('ucr.user_id', $actor->id)
            ->whereNotNull('c.user_id');
        $this->horsDesAgencesFermees($sub, 'c.agency_id', $fermees);
        $this->liveAttachment($sub, 'ucr.user_id', 'c.agency_id');

        return $sub;
    }

    /**
     * TCK-2753 (S2) — les fils rattachés à un bail ou à un bien d'une agence de `$fermees`, sauf le
     * fil d'un bail dont l'acteur est le LOCATAIRE : la règle de {@see ConversationAccess::contextAllowsWriting()}.
     * TCK-2745 — {@see MessagingRelation::filsVisibles()} l'écarte aussi du « dernier échange ».
     *
     * @param  list<int>  $fermees
     */
    public function filsFermes(QueryBuilder $c, User $actor, array $fermees): QueryBuilder
    {
        return $c->select('fc.id')
            ->from('conversations as fc')
            ->where(fn (QueryBuilder $w) => $w
                ->whereIn('fc.lease_id', fn (QueryBuilder $l) => $l->select('fl.id')
                    ->from('leases as fl')
                    ->whereIn('fl.agency_id', $fermees)
                    ->where(fn (QueryBuilder $t) => $t->whereNull('fl.tenant_id')
                        ->orWhereNotIn('fl.tenant_id', fn (QueryBuilder $cu) => $cu->select('id')
                            ->from('customers')
                            ->where('user_id', $actor->id))))
                ->orWhereIn('fc.property_id', fn (QueryBuilder $p) => $p->select('fp.id')
                    ->from('properties as fp')
                    ->whereIn('fp.agency_id', $fermees)));
    }

    /**
     * TCK-2851 — règle 5 : les agents attribués aux baux en cours dont `$actor` est le locataire, s'ils
     * ont un profil agent ou administrateur ACTIF (non supprimé) dans l'agence du bail — l'équipe de
     * {@see orTeamOf()}, jugée sur l'agence du bail.
     */
    private function agentsDesBauxDe(QueryBuilder $sub, User $actor): QueryBuilder
    {
        return $sub->select('l5.agent_id')
            ->from('leases as l5')
            ->join('customers as c5', 'c5.id', '=', 'l5.tenant_id')
            ->whereNull('l5.deleted_at')
            ->whereNull('c5.deleted_at')
            ->where('c5.user_id', $actor->id)
            ->whereIn('l5.status', Lease::ONGOING_STATUSES)
            ->whereNotNull('l5.agent_id')
            ->where(function (QueryBuilder $w) {
                foreach ([
                    'agent_profiles' => AgentProfileStatus::Active->value,
                    'agency_admin_profiles' => AgencyAdminProfileStatus::Active->value,
                ] as $table => $active) {
                    $w->orWhereExists(fn (QueryBuilder $p) => $p->selectRaw('1')
                        ->from($table)
                        ->whereColumn($table.'.user_id', 'l5.agent_id')
                        ->whereColumn($table.'.agency_id', 'l5.agency_id')
                        ->where($table.'.status', $active)
                        ->whereNull($table.'.deleted_at'));
                }
            });
    }

    /**
     * TCK-2753 (S2) — la fiche d'une agence de `$fermees` ne relie plus l'acteur rattaché.
     *
     * @param  list<int>  $fermees
     */
    private function horsDesAgencesFermees(QueryBuilder $sub, string $agencyColumn, array $fermees): void
    {
        if ($fermees !== []) {
            $sub->where(fn (QueryBuilder $w) => $w->whereNull($agencyColumn)->orWhereNotIn($agencyColumn, $fermees));
        }
    }

    /**
     * TCK-1713 (P153.06) — le rattachement de `$userColumn` à une fiche ne compte que si la fiche n'a
     * pas d'agence, ou s'il a un profil (bailleur, agent, admin, de tout statut, non supprimé) dans
     * l'agence de la fiche. Un bailleur rattaché à son locataire en a un ; l'agent retiré n'en a plus.
     */
    private function liveAttachment(QueryBuilder $sub, string $userColumn, string $agencyColumn): void
    {
        $sub->where(function (QueryBuilder $w) use ($userColumn, $agencyColumn) {
            $w->whereNull($agencyColumn);
            foreach (['owner_profiles', 'agent_profiles', 'agency_admin_profiles'] as $table) {
                $w->orWhereExists(fn (QueryBuilder $p) => $p->selectRaw('1')
                    ->from($table)
                    ->whereColumn($table.'.user_id', $userColumn)
                    ->whereColumn($table.'.agency_id', $agencyColumn)
                    ->whereNull($table.'.deleted_at'));
            }
        });
    }

    /**
     * Les identifiants de `$userIds` que `$actor` ne peut PAS joindre. L'acteur lui-même n'y
     * figure jamais : l'inclure est redondant, pas interdit (le service le retire).
     *
     * @param  array<int, int|string>  $userIds
     * @return list<int>
     */
    public function outOfReach(User $actor, array $userIds, ?Conversation $conversation = null): array
    {
        $wanted = array_values(array_unique(array_filter(
            array_map('intval', $userIds),
            fn (int $id) => $id !== (int) $actor->id,
        )));

        if ($wanted === []) {
            return [];
        }

        $reachable = $this->query($actor, $conversation)
            ->whereIn('users.id', $wanted)
            ->pluck('users.id')
            ->map(fn ($id) => (int) $id)
            ->all();

        return array_values(array_diff($wanted, $reachable));
    }

    /**
     * P51.02 — restreint `$query` (sur `conversation_participants as {$alias}`) aux participations
     * closes par un RETRAIT d'un administrateur, et non par un départ volontaire. Le schéma ne dit
     * pas qui a posé `left_at` : c'est le dernier message système `participant_removed` qui le dit
     * (`self_leave`, {@see SystemMessageFactory::participantRemoved()}). Une ré-invitation remet
     * `left_at` à null, et la participation compte de nouveau.
     */
    private function removedByAdmin(QueryBuilder $query, string $alias): QueryBuilder
    {
        return $query->select(DB::raw(1))
            ->whereNotNull("{$alias}.left_at")
            ->whereExists(fn (QueryBuilder $m) => $m->from('messages as rm')
                ->whereColumn('rm.conversation_id', "{$alias}.conversation_id")
                ->where('rm.type', MessageType::System->value)
                ->where('rm.metadata->event', SystemMessageFactory::EVENT_PARTICIPANT_REMOVED)
                ->whereRaw("rm.metadata->>'target_id' = {$alias}.user_id::text")
                ->whereRaw("coalesce(rm.metadata->>'self_leave', 'false') <> 'true'")
                ->whereNotExists(fn (QueryBuilder $later) => $later->from('messages as rl')
                    ->select(DB::raw(1))
                    ->whereColumn('rl.conversation_id', 'rm.conversation_id')
                    ->where('rl.type', MessageType::System->value)
                    ->where('rl.metadata->event', SystemMessageFactory::EVENT_PARTICIPANT_REMOVED)
                    ->whereRaw("rl.metadata->>'target_id' = rm.metadata->>'target_id'")
                    ->whereColumn('rl.id', '>', 'rm.id')));
    }

    /** L'équipe ACTIVE d'une agence : ses agents et ses administrateurs. */
    private function orTeamOf(Builder $reach, int $agencyId): void
    {
        $reach->orWhereHas('agentProfiles', fn (Builder $p) => $p->active()->where('agency_id', $agencyId))
            ->orWhereHas('agencyAdminProfiles', fn (Builder $p) => $p->active()->where('agency_id', $agencyId));
    }

    /**
     * L'agence du bien de la conversation, ou du bien de son bail — `null` sans contexte. TCK-3253 (ADR-0138,
     * amendement du 2026-12-23) — le bien se lit corbeille comprise : son équipe reste joignable dans le groupe.
     */
    private function contextAgencyId(Conversation $conversation): ?int
    {
        $agenceDe = fn (?int $propertyId): ?int => $propertyId === null
            ? null
            : Property::withTrashed()->whereKey($propertyId)->value('agency_id');

        return $agenceDe($conversation->property_id) ?? $agenceDe($conversation->lease?->property_id);
    }
}
