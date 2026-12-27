<?php

namespace App\Listeners\Maintenance;

use App\Events\Maintenance\MaintenanceStatusChanged;
use App\Models\Conversation;
use App\Models\Enums\MaintenanceStatus;
use App\Models\MaintenanceRequest;
use App\Models\User;
use App\Services\Messaging\CodesDuFil;
use App\Services\Messaging\EvenementsDuFil;
use App\Services\Messaging\FilDeLObjet;
use App\Services\Messaging\GroupConversationService;

/**
 * TCK-592 (P19) — le fil de discussion d'une intervention.
 *
 * Une conversation pouvait porter `maintenance_request_id`, mais rien ne la créait. Désormais :
 *
 *  - **première assignation** : conversation de groupe créée par `GroupConversationService` — le
 *    donneur d'ordre qui assigne (à défaut, le bailleur du bien), le prestataire, le demandeur ;
 *  - **réassignation** : le prestataire précédent quitte le fil, le nouveau y entre — une seule
 *    conversation par intervention, jamais une seconde ;
 *  - **chaque `MaintenanceStatusChanged`** : un message `event` (TCK-2958, ADR-0128 § 3) dont l'objet
 *    est la demande et le code `maintenance.<cause>` ({@see CodesDuFil}), écrit par `EvenementsDuFil` ;
 *    le front rend le texte dans la langue du lecteur.
 *
 * Synchrone, à dessein : la fiche renvoyée par l'assignation doit pouvoir proposer « Discuter ».
 * L'événement est `ShouldDispatchAfterCommit` : la demande est écrite quand ceci s'exécute.
 */
class SyncMaintenanceConversation
{
    public function __construct(
        private readonly GroupConversationService $groups,
        private readonly EvenementsDuFil $evenements,
    ) {}

    public function handle(MaintenanceStatusChanged $event): void
    {
        // TCK-1756 (P154.01) — `assignee` RELUE, jamais `loadMissing` : l'instance de l'événement a
        // pu charger la relation avant que `assigned_to` change, et le fil gardait alors l'ancien
        // prestataire (et remettait celui qui refuse).
        $event->maintenanceRequest->bienSuivi();
        $mr = $event->maintenanceRequest->loadMissing(['property', 'requester'])->load('assignee');
        // TCK-2372 (P250.03) — le fil se lit par la relation seule, relue (jamais la copie chargée).
        $conversation = $mr->conversation()->first();

        if ($conversation === null) {
            if ($event->cause !== MaintenanceStatusChanged::CAUSE_ASSIGNED || $mr->assignee === null) {
                return;
            }
            $conversation = $this->open($mr, $event->actor);
        } elseif (in_array($event->cause, [
            MaintenanceStatusChanged::CAUSE_ASSIGNED,
            MaintenanceStatusChanged::CAUSE_UNASSIGNED,
            MaintenanceStatusChanged::CAUSE_DECLINED,
        ], true)) {
            $this->swapProvider($conversation, $mr, $event);
        }

        // TCK-2958 (ADR-0128 § 3) — un `event` sur la demande, au code fermé ; `data` ne porte que des
        // codes et des noms que tout participant lit déjà (jamais un montant), `content` = le code.
        // TCK-2967 — l'annulation a SON code (elle passe par `transition`, qui ne la dit pas) : il clôt tout ce
        // que la demande attendait encore (`eteint` au catalogue). `data.status` reste `cancelled`.
        $code = $event->to === MaintenanceStatus::Cancelled ? CodesDuFil::INTERVENTION_ANNULEE : CodesDuFil::intervention($event->cause);
        $tombe = $event->passageAVenirTombe();
        $this->evenements->ecrire($conversation, $mr, $code, [
            'status' => $event->to->value,
            'from' => $event->from?->value,
            'provider_name' => $this->nameOf(in_array($event->cause, [MaintenanceStatusChanged::CAUSE_ASSIGNED, MaintenanceStatusChanged::CAUSE_ACCEPTED], true)
                ? $mr->assignee
                : User::query()->find($event->context['previous_assignee_id'] ?? $mr->assigned_to)),
            'actor_name' => $event->actor?->nameWithoutContact(),
            ...($tombe !== null ? [MaintenanceStatusChanged::PREVIOUS_SCHEDULED_AT => $tombe] : []),
        ], $this->gesteAttendu($conversation, $mr, $event->cause));
    }

    /**
     * TCK-2961 (ADR-0128 § 5) — un devis soumis, ou remonté au bailleur, attend une décision : celle
     * des participants actifs que `MaintenanceRequestPolicy::decideQuote` autorise, jugée sur la demande
     * relue. Les autres avis gardent `action_for` vide (TCK-2958).
     *
     * @return list<User>
     */
    private function gesteAttendu(Conversation $conversation, MaintenanceRequest $mr, string $cause): array
    {
        if (! in_array($cause, [MaintenanceStatusChanged::CAUSE_QUOTE_SUBMITTED, MaintenanceStatusChanged::CAUSE_QUOTE_AWAITING_OWNER, MaintenanceStatusChanged::CAUSE_QUOTE_REOPENED], true)) {
            return [];
        }

        return FilDeLObjet::participantsQui($conversation, fn (User $participant): bool => $participant->can('decideQuote', $mr));
    }

    private function open(MaintenanceRequest $mr, ?User $actor): Conversation
    {
        $creator = $actor ?? $mr->property?->owner ?? $mr->assignee;

        // TCK-804 — no group invite here: the provider and the requester are already told by
        // `maintenance.assigned` and `maintenance.step_*` (TCK-592), and nobody chose this group.
        return $this->groups->create(
            $creator,
            $mr->title,
            array_values(array_filter([$mr->assigned_to, $mr->requester_id])),
            $mr->property_id,
            $mr->lease_id,
            $mr->id,
            sendInvites: false,
            // TCK-2957 (ADR-0128 § 1) — un fil d'intervention neuf NAÎT avec son sujet ; la reprise de
            // la migration ne couvre que ceux d'avant.
            sujet: $mr,
        );
    }

    private function swapProvider(Conversation $conversation, MaintenanceRequest $mr, MaintenanceStatusChanged $event): void
    {
        $actor = $event->actor ?? $mr->property?->owner;
        $previous = User::query()->find($event->context['previous_assignee_id'] ?? null);

        // Le prestataire sortant quitte le fil — sauf s'il y est à un autre titre (demandeur, ou
        // créateur et seul administrateur du groupe).
        if ($previous !== null && $previous->id !== $mr->requester_id && $previous->id !== $mr->assigned_to) {
            $isActive = $conversation->participants()->where('users.id', $previous->id)->wherePivotNull('left_at')->exists();
            $isCreator = (int) $conversation->created_by === $previous->id;
            if ($isActive && ! $isCreator && $actor !== null) {
                $this->groups->removeParticipant($conversation, $actor, $previous);
            }
        }

        if ($mr->assignee !== null && $actor !== null) {
            $this->groups->addParticipants($conversation, $actor, [$mr->assignee->id]);
        }
    }

    private function nameOf(?User $user): ?string
    {
        if ($user === null) {
            return null;
        }

        return trim($user->first_name.' '.$user->last_name) ?: $user->username;
    }
}
