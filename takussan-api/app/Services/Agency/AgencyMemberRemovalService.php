<?php

namespace App\Services\Agency;

use App\Exceptions\ApiError;
use App\Models\Agency;
use App\Models\Conversation;
use App\Models\ConversationParticipant;
use App\Models\Enums\ConversationType;
use App\Models\Enums\RoleDelegationStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Services\Calendar\CalendarFeedService;
use App\Services\Membership\AdministrateurReserve;
use App\Services\Membership\AgencyRoleService;
use App\Services\Membership\ChangementDeRole;
use App\Services\Membership\MembresJoignables;
use App\Services\Messaging\RelaisDAdministrateur;
use App\Services\Permissions\RoleDelegationService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * TCK-591 §8 — LE chemin de retrait d'un membre du personnel d'une agence.
 *
 * Il y en avait deux : `AgencyController::removeAgent`, atteint par l'écran Équipe, supprimait les
 * profils sans aucune journalisation ; `AgentInvitationService::remove`, journalisé, n'était atteint
 * que par un endpoint qu'aucun écran n'appelle. Les deux délèguent ici.
 *
 * Ce que le retrait garde et ajoute :
 *  - les deux gardes historiques : l'administrateur principal (`primary_admin_id`) et le dernier
 *    administrateur joignable ({@see MembresJoignables}), compté SOUS VERROU ;
 *  - TCK-3727 — le dernier membre qui gère les rôles, sauf administrateur principal joignable ;
 *  - TCK-3705 — un administrateur ne se retire que par {@see AdministrateurReserve} ;
 *  - un membre du personnel seulement — `AgentProfile` OU `AgencyAdminProfile` dans l'agence. Un
 *    bailleur seul n'est pas « retiré de l'équipe » : 422 `agency_member.not_staff` ;
 *  - un portefeuille non vide exige une passation, ou `leave_unassigned` ASSUMÉ (422
 *    `agency_member.portfolio_not_empty`, avec les comptes) ;
 *  - un journal `activity('Membership')` : `agent_removed` / `agency_admin_removed` ;
 *  - l'extinction de ce que la présence ouvrait : flux iCalendar du membre dans l'agence (ADR-0034),
 *    délégations où il figure ou qu'il a accordées, absences où il figure (ADR-0035), marque d'agent principal de ses lignes de
 *    collaboration (TCK-1333 — la ligne reste).
 */
class AgencyMemberRemovalService
{
    public function __construct(
        private readonly AgentPortfolio $portfolio,
        private readonly CalendarFeedService $feeds,
        private readonly RoleDelegationService $delegations,
        private readonly RelaisDAdministrateur $relais,
    ) {}

    /** @return list<string> les profils supprimés (`agent`, `agency_admin`) */
    public function remove(Agency $agency, User $member, User $actor, bool $leaveUnassigned = false): array
    {
        $agencyId = (int) $agency->id;
        $hasAgent = $member->agentProfiles()->where('agency_id', $agencyId)->exists();
        $hasAdmin = $member->agencyAdminProfiles()->where('agency_id', $agencyId)->exists();

        if (! $hasAgent && ! $hasAdmin) {
            abort_code_if($member->isOwnerAt($agencyId), 422, 'agency_member.not_staff');
            abort_code(422, 'agency_member.not_in_agency');
        }
        abort_code_if($member->id === $agency->primary_admin_id, 422, 'agency_member.cannot_remove_primary_admin');
        AdministrateurReserve::exiger($agency, $member, $actor);

        if (! $leaveUnassigned && ! $this->portfolio->isEmpty($agency, $member)) {
            throw (new ApiError(422, 'agency_member.portfolio_not_empty'))->with([
                'portfolio' => $this->portfolio->inventory($agency, $member),
            ]);
        }

        return DB::transaction(function () use ($agency, $agencyId, $member, $actor, $hasAgent, $hasAdmin, $leaveUnassigned) {
            // TCK-2744 (d2) — l'ordre global des verrous est bien → visite → utilisateur (celui des
            // écrivains de visites, `VisitSchedulingService::verrouillerBienPuisVisite`) : les biens
            // dont il est l'agent principal AVANT le membre. Pris dans l'autre sens, le retrait et la
            // confirmation d'une de ses visites sur un tel bien s'interbloquaient (40P01, 20 sur 20).
            $this->lockMarkedProperties($member, $agencyId);
            // P252.03 (TCK-3100) — puis ses groupes, eux aussi avant sa ligne `users`.
            $this->relais->verrouillerLesGroupes($member, $agencyId);
            $locked = User::query()->whereKey($member->id)->lockForUpdate()->first();
            // L'agence après le bien et le membre : ce qui reste se compte sous le verrou que prennent aussi
            // {@see ChangementDeRole} et {@see AgencyRoleService}. Pas un `for update`, qui heurterait la clé
            // étrangère du journal.
            Agency::query()->whereKey($agencyId)->lock('for no key update')->first(['id']);
            if ($hasAdmin && $locked !== null) {
                abort_code_unless(MembresJoignables::unAutreAdministrateur($agencyId, $member), 422, 'agency_member.cannot_remove_last_admin');
            }
            MembresJoignables::refuserLeDernierGestionnaire($agency, $member);

            $removed = [];
            if ($hasAgent) {
                $member->agentProfiles()->where('agency_id', $agencyId)->delete();
                $removed[] = 'agent';
            }
            if ($hasAdmin) {
                $member->agencyAdminProfiles()->where('agency_id', $agencyId)->delete();
                $removed[] = 'agency_admin';
            }

            $this->dropDelegationsAndMarks($member, $agencyId, $actor);
            $this->feeds->revoke($member, $agencyId);
            $this->leaveUnreadableLeaseThreads($member, $agencyId);

            activity('Membership')
                ->causedBy($actor)
                ->performedOn($member)
                ->withProperties([
                    'agency_id' => $agencyId,
                    'member_id' => $member->id,
                    'removed_profiles' => $removed,
                    'leave_unassigned' => $leaveUnassigned,
                ])
                ->event($hasAgent ? 'agent_removed' : 'agency_admin_removed')
                ->log($hasAgent ? 'agent_removed' : 'agency_admin_removed');

            return $removed;
        });
    }

    /**
     * TCK-1711 (P153.04) — `ConversationAccess` n'a pas de branche « bail » : la participation y
     * suffit. Le retrait fait donc quitter (`left_at`) au retiré les fils rattachés à un bail de
     * l'agence dont il ne lit plus le bail (`LeasePolicy::view`, jugé APRÈS la suppression de ses
     * profils). Le retiré qui reste partie au bail (bailleur, locataire) garde son fil ; les autres
     * participants ne sont pas touchés, sauf l'héritier du rôle d'administrateur d'un groupe
     * ({@see RelaisDAdministrateur::quitter()}, P252.03).
     */
    private function leaveUnreadableLeaseThreads(User $member, int $agencyId): void
    {
        $retire = $member->fresh();
        if ($retire === null) {
            return;
        }

        ConversationParticipant::query()
            ->where('user_id', $member->id)
            ->whereNull('left_at')
            ->whereIn('conversation_id', Conversation::query()
                ->whereIn('lease_id', Lease::query()->where('agency_id', $agencyId)->select('id'))
                ->select('id'))
            ->with('conversation.lease')
            ->get()
            ->reject(fn (ConversationParticipant $p) => $p->conversation?->lease !== null && $retire->can('view', $p->conversation->lease))
            ->each(fn (ConversationParticipant $p) => $p->conversation?->type === ConversationType::Group
                ? $this->relais->quitter($p->conversation, $member, $agencyId)
                : $p->forceFill(['left_at' => now()])->save());

        // P191.02 (TCK-2021) — de même pour un groupe rattaché au seul bien (sans bail) d'un bien de
        // l'agence, jugé par `PropertyPolicy::view` : `NewGroupDialog` ouvre de tels groupes.
        ConversationParticipant::query()
            ->where('user_id', $member->id)
            ->whereNull('left_at')
            ->whereIn('conversation_id', Conversation::query()
                ->where('type', ConversationType::Group->value)
                ->whereNull('lease_id')
                ->whereIn('property_id', Property::withTrashed()->where('agency_id', $agencyId)->select('id'))
                ->select('id'))
            ->with(['conversation.property' => fn ($q) => $q->withTrashed()])
            ->get()
            ->reject(fn (ConversationParticipant $p) => $p->conversation?->property !== null && $retire->can('view', $p->conversation->property))
            ->each(fn (ConversationParticipant $p) => $this->relais->quitter($p->conversation, $member, $agencyId));
    }

    /**
     * TCK-2172 (P204.05, décision du porteur du 2026-10-24) — LA méthode commune au retrait et à
     * l'effacement (`AccountDeletionService::anonymize()`) : les délégations de rôle où figure le
     * membre (délégué ou remplacé) sont révoquées (ADR-0035), et ses marques d'agent principal
     * tombent (TCK-1333). P275.03 (TCK-3337) — celles qu'il a ACCORDÉES le sont aussi, celle liée à une
     * absence comprise ; l'absence qu'il a déclarée reste, elle vaut pour l'agence. `$agencyId` nul : dans toutes les agences — l'effacement. Le référent
     * client reste un sujet à part.
     */
    public function dropDelegationsAndMarks(User $member, ?int $agencyId, User $actor): void
    {
        RoleDelegation::query()
            ->when($agencyId !== null, fn ($q) => $q->where('agency_id', $agencyId))
            ->where(fn ($q) => $q->where('user_id', $member->id)->orWhere('replaces_user_id', $member->id)
                ->orWhere(fn ($accordees) => $accordees->where('delegator_id', $member->id)->roleDelegations()))
            ->whereIn('status', [RoleDelegationStatus::Scheduled, RoleDelegationStatus::Active])
            ->orderBy('id')
            ->get()
            ->each(fn (RoleDelegation $d) => $this->delegations->revoke($d, $actor));

        $this->dropPrimaryMarks($member, $agencyId);
    }

    /**
     * TCK-1333 (P121.04, décision du porteur) — un non-membre ne porte plus la marque d'agent
     * principal d'un bien de l'agence : elle tombe dans le repli, comme pour un repreneur refusé
     * (TCK-1253). La ligne reste — seule la marque part. Les biens sont verrouillés d'abord, par
     * identifiant croissant (ADR-0059 §3 : bien → lignes, l'ordre de `PrimaryAgentDesignator`).
     */
    private function dropPrimaryMarks(User $member, ?int $agencyId): void
    {
        if ($this->lockMarkedProperties($member, $agencyId) === []) {
            return;
        }

        foreach ($this->markedRows($member, $agencyId)->get() as $row) {
            $row->forceFill(['is_primary' => false])->save();
        }
    }

    /**
     * Les biens dont le membre est l'agent principal (dans l'agence, ou partout si `null`),
     * verrouillés par identifiant croissant. TCK-2744 (d2) — appelé AVANT tout verrou sur la ligne
     * `users` du membre : bien → visite → utilisateur est l'ordre de tout le dépôt
     * (`takussan-api/CLAUDE.md`, « Migrations — les pièges PostgreSQL »). Le rappeler dans la même
     * transaction ne coûte rien : PostgreSQL ne reprend pas un verrou déjà tenu.
     *
     * @return list<int>
     */
    public function lockMarkedProperties(User $member, ?int $agencyId): array
    {
        $propertyIds = $this->markedPropertyIds($member, $agencyId);
        if ($propertyIds === []) {
            return [];
        }

        return Property::withTrashed()->whereIn('id', $propertyIds)->orderBy('id')->lockForUpdate()->pluck('id')->all();
    }

    /**
     * Les biens où le membre porte la marque d'agent principal, sans verrou : l'effacement d'un
     * compte (`AccountDeletionService::anonymize`) les verrouille avec ceux de ses visites, en UNE
     * passe triée.
     *
     * @return list<int>
     */
    public function markedPropertyIds(User $member, ?int $agencyId): array
    {
        return array_map('intval', $this->markedRows($member, $agencyId)->pluck('property_id')->all());
    }

    /** @return Builder<PropertyCollaborator> */
    private function markedRows(User $member, ?int $agencyId): Builder
    {
        return PropertyCollaborator::query()
            ->where('user_id', $member->id)
            ->where('is_primary', true)
            ->when($agencyId !== null, fn ($q) => $q->whereIn('property_id', Property::withTrashed()->where('agency_id', $agencyId)->select('id')));
    }
}
