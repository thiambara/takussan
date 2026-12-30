<?php

namespace App\Listeners\Maintenance;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Events\Maintenance\MaintenanceScheduleChanged;
use App\Events\Maintenance\MaintenanceStatusChanged;
use App\Models\Enums\MaintenanceStatus;
use App\Models\MaintenanceRequest;
use App\Models\User;
use App\Services\Maintenance\MaintenanceParticipants;
use App\Services\Maintenance\ProviderEligibility;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Model\NotificationService;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Property\BailleurDuBien;
use Illuminate\Contracts\Queue\ShouldQueue;

/**
 * TCK-592 (C7, P4, P13, O14) — chacun apprend ce qui le regarde, dans SA langue.
 *
 * `transition()`, `complete()` et l'assignation ne notifiaient personne ; les seules notifications
 * du domaine étaient en prose française écrite en dur, et le devis allait au demandeur (le
 * locataire : il recevait le prix négocié, l'agence rien).
 *
 *  - **prestataire** : assignation, retrait, demande de devis, décision sur son devis, issue de la
 *    clôture (confirmée, contestée, automatique), annulation ;
 *  - **demandeur** : chaque étape visible ({@see self::REQUESTER_STEPS}), avec le passage prévu
 *    (`scheduled_at`), et ce passage quand il tombe avec le prestataire (TCK-3749) — **jamais** un
 *    montant ni une étape de devis ;
 *  - **donneurs d'ordre** (bailleur + équipe) : acceptation, refus avec son motif, devis soumis,
 *    intervention confiée ou retirée par le bailleur (P351.08), décision du bailleur sur un devis qu'il devait trancher (TCK-3751), fin des travaux, issue de la clôture, annulation ;
 *  - **toutes les parties** : le passage fixé ou déplacé (TCK-2012, {@see self::handleScheduleChanged()}).
 *
 * L'auteur du geste n'est jamais notifié de son propre geste ; un destinataire qui tient deux rôles
 * ne reçoit qu'une notification, celle du premier rôle listé.
 */
class NotifyMaintenanceParticipants implements ShouldQueue
{
    /** Les étapes que le demandeur voit passer. Les états de devis n'en sont pas (P13). */
    private const REQUESTER_STEPS = ['acknowledged', 'assigned', 'in_progress', 'completed', 'closed', 'cancelled'];

    public function __construct(
        private readonly NotificationService $notifications,
        private readonly MaintenanceParticipants $participants,
        private readonly ProviderEligibility $eligibility,
    ) {}

    public function handle(MaintenanceStatusChanged $event): void
    {
        $event->maintenanceRequest->bienSuivi();
        $mr = $event->maintenanceRequest->loadMissing(['property.agency', 'property.owner', 'assignee', 'requester']);

        $sends = [];
        foreach ($this->plan($event, $mr) as [$recipients, $key, $extra]) {
            foreach ($recipients as $recipient) {
                if (! $recipient instanceof User
                    || $recipient->id === $event->actor?->id
                    || isset($sends[$recipient->id])) {
                    continue;
                }
                $sends[$recipient->id] = [$recipient, $key, $extra];
            }
        }

        foreach ($sends as [$recipient, $key, $extra]) {
            $this->send($recipient, $key, $extra, $mr, $event);
        }
    }

    /**
     * TCK-2012 (P184.01, décision du porteur) — le passage fixé ou déplacé : un seul code,
     * `maintenance.schedule_changed`, au prestataire, au demandeur et aux donneurs d'ordre, sauf à
     * l'auteur ; une notification par destinataire, quel que soit le nombre de ses rôles.
     */
    public function handleScheduleChanged(MaintenanceScheduleChanged $event): void
    {
        $event->maintenanceRequest->bienSuivi();
        $mr = $event->maintenanceRequest->loadMissing(['property.agency', 'property.owner', 'assignee', 'requester']);
        if ($mr->scheduled_at === null) {
            return;
        }

        $sends = [];
        foreach ([$this->providerRecipient($mr), $mr->requester, ...$this->participants->principals($mr)] as $recipient) {
            if ($recipient instanceof User && $recipient->id !== $event->actor?->id) {
                $sends[$recipient->id] = $recipient;
            }
        }

        $params = ['request' => (string) $mr->title, 'scheduled_at' => $mr->scheduled_at->toIso8601String()];
        foreach ($sends as $recipient) {
            $this->notifications->send($recipient, NotificationCode::MaintenanceScheduleChanged, $params, NotificationTarget::of('maintenance', $mr->id));
        }
    }

    /**
     * @return list<array{0: iterable<User|null>, 1: string, 2: array<string, mixed>}>
     */
    private function plan(MaintenanceStatusChanged $event, MaintenanceRequest $mr): array
    {
        $provider = [$this->providerRecipient($mr)];
        $requester = [$mr->requester];
        $principals = fn () => $this->participants->principals($mr);
        // P351.08 — le bailleur confie ou retire lui-même : l'équipe l'apprend. Faits par elle, rien de neuf.
        $parLeBailleur = fn () => BailleurDuBien::faceALAgence($event->actor, $mr->property) ? $principals() : [];
        $previous = fn () => [User::query()->find($event->context['previous_assignee_id'] ?? null)];
        $step = fn (string $status) => [$requester, 'step', ['status_key' => $status]];

        return match ($event->cause) {
            MaintenanceStatusChanged::CAUSE_ASSIGNED => [
                $this->confie($mr, $provider),
                [$previous(), 'unassigned', []],
                $step('assigned'),
                [$parLeBailleur(), 'assigned_by_owner', []],
            ],
            MaintenanceStatusChanged::CAUSE_UNASSIGNED => [
                [$previous(), 'unassigned', []],
                ...$this->passageTombe($event, $requester),
                [$parLeBailleur(), 'unassigned_by_owner', []],
            ],
            MaintenanceStatusChanged::CAUSE_ACCEPTED => [[$principals(), 'accepted', []]],
            MaintenanceStatusChanged::CAUSE_DECLINED => [
                [$principals(), 'declined', ['reason' => (string) ($event->context['reason'] ?? '')]],
                ...$this->passageTombe($event, $requester),
            ],
            MaintenanceStatusChanged::CAUSE_QUOTE_REQUESTED => [[$provider, 'quote_requested', []]],
            MaintenanceStatusChanged::CAUSE_QUOTE_SUBMITTED => [[$principals(), 'quote_submitted', []]],
            MaintenanceStatusChanged::CAUSE_QUOTE_AWAITING_OWNER => [[[$mr->property?->owner], 'quote_awaiting_owner', []]],
            // TCK-3751 (P321.06) — en `awaiting_owner`, seul le bailleur tranche : l'équipe qui lui avait soumis le
            // devis attendait sa réponse. Décidé autrement, elle ou lui l'a fait sans l'attendre.
            MaintenanceStatusChanged::CAUSE_QUOTE_APPROVED => [
                [$provider, 'quote_approved', []],
                [$event->from === MaintenanceStatus::AwaitingOwner ? $principals() : [], 'quote_approved_by_owner', []],
            ],
            MaintenanceStatusChanged::CAUSE_QUOTE_REJECTED => [
                [$provider, 'quote_rejected', ['reason' => (string) ($event->context['reason'] ?? '')]],
                [$event->from === MaintenanceStatus::AwaitingOwner ? $principals() : [], 'quote_rejected_by_owner', ['reason' => (string) ($event->context['reason'] ?? '')]],
            ],
            MaintenanceStatusChanged::CAUSE_QUOTE_REOPENED => [[$provider, 'quote_reopened', []]],
            MaintenanceStatusChanged::CAUSE_COMPLETED => [[$principals(), 'completed', []], $step('completed')],
            MaintenanceStatusChanged::CAUSE_CONFIRMED => [[$provider, 'confirmed', []], [$principals(), 'confirmed', []]],
            MaintenanceStatusChanged::CAUSE_CONTESTED => [
                [$provider, 'contested', ['comment' => (string) ($event->context['comment'] ?? '')]],
                [$principals(), 'contested', ['comment' => (string) ($event->context['comment'] ?? '')]],
            ],
            MaintenanceStatusChanged::CAUSE_AUTO_CLOSED => [
                [$provider, 'auto_closed', ['days' => (int) ($event->context['days'] ?? 7)]],
                [$principals(), 'auto_closed', ['days' => (int) ($event->context['days'] ?? 7)]],
                [$requester, 'auto_closed', ['days' => (int) ($event->context['days'] ?? 7)]],
            ],
            default => $this->planTransition($event, $provider, $principals, $step),
        };
    }

    /**
     * TCK-4046 (P354.05) — au prestataire : l'avis porte le passage qu'il reprend, s'il est encore À VENIR.
     *
     * @param  list<?User>  $provider
     * @return array{0: list<?User>, 1: string, 2: array<string, mixed>}
     */
    private function confie(MaintenanceRequest $mr, array $provider): array
    {
        return $mr->scheduled_at?->isFuture()
            ? [$provider, 'assigned_scheduled', ['scheduled_at' => $mr->scheduled_at->toIso8601String()]]
            : [$provider, 'assigned', []];
    }

    /**
     * TCK-3749 (P321.05) — au demandeur, à qui un passage À VENIR avait été annoncé et que personne ne tiendra plus. Ni le
     * motif ni le nom : ils regardent les donneurs d'ordre.
     *
     * @param  list<?User>  $requester
     * @return list<array{0: list<?User>, 1: string, 2: array<string, mixed>}>
     */
    private function passageTombe(MaintenanceStatusChanged $event, array $requester): array
    {
        $previous = $event->passageAVenirTombe();

        return $previous !== null ? [[$requester, 'schedule_dropped', ['scheduled_at' => $previous]]] : [];
    }

    /**
     * TCK-1349 (P153.08) — sur un bien d'agence, l'assigné que {@see ProviderEligibility::isAssignable}
     * refuse (collaboration finie, profil suspendu, membre retiré) n'a plus d'accès à l'intervention
     * (`MaintenanceRequestPolicy::isAssignedProvider`) : l'avis le mènerait à un refus. Un bien sans
     * agence garde ses avis : aucun prestataire n'y est « assignable » au sens du prédicat.
     */
    private function providerRecipient(MaintenanceRequest $mr): ?User
    {
        $assignee = $mr->assignee;
        if ($assignee === null || $mr->property?->agency_id === null) {
            return $assignee;
        }

        return $this->eligibility->isAssignable($assignee, $mr->property) ? $assignee : null;
    }

    /**
     * Le statut générique (`PUT …/status`, démarrage) : seuls l'annulation et la fin intéressent
     * le prestataire et les donneurs d'ordre ; le demandeur voit ses étapes.
     */
    private function planTransition(MaintenanceStatusChanged $event, array $provider, \Closure $principals, \Closure $step): array
    {
        // TCK-2917 (ADR-0118 § 1) — le motif de qui a annulé, lu sur la colonne (jamais le `context`
        // d'une annulation du système, qui porte un code d'audit).
        $reason = $event->to === MaintenanceStatus::Cancelled ? $event->maintenanceRequest->cancellation_reason : null;
        $cancelled = $reason !== null ? ['cancelled_with_reason', ['reason' => $reason]] : ['cancelled', []];

        $plan = match ($event->to) {
            MaintenanceStatus::Cancelled => [[$provider, ...$cancelled], [$principals(), ...$cancelled]],
            MaintenanceStatus::Completed => [[$principals(), 'completed', []]],
            default => [],
        };

        if ($event->from !== $event->to && in_array($event->to->value, self::REQUESTER_STEPS, true)) {
            $plan[] = $reason !== null
                ? [$step('cancelled')[0], 'step_cancelled_with_reason', ['reason' => $reason]]
                : $step($event->to->value);
        }

        return $plan;
    }

    /**
     * TCK-588 (ADR-0032) — un code et des paramètres bruts : le texte se rend dans la langue du
     * destinataire, à l'émission (ligne stockée, e-mail) comme dans la cloche.
     *
     * @param  array<string, mixed>  $extra
     */
    private function send(User $recipient, string $key, array $extra, MaintenanceRequest $mr, MaintenanceStatusChanged $event): void
    {
        $params = ['request' => (string) $mr->title];

        $code = match ($key) {
            'assigned' => NotificationCode::MaintenanceAssigned,
            'assigned_scheduled' => NotificationCode::MaintenanceAssignedScheduled,
            'unassigned' => NotificationCode::MaintenanceUnassigned,
            'assigned_by_owner' => NotificationCode::MaintenanceAssignedByOwner,
            'unassigned_by_owner' => NotificationCode::MaintenanceUnassignedByOwner,
            'accepted' => NotificationCode::MaintenanceAccepted,
            'declined' => NotificationCode::MaintenanceDeclined,
            'quote_requested' => NotificationCode::MaintenanceQuoteRequested,
            'quote_submitted' => NotificationCode::MaintenanceQuoteSubmitted,
            'quote_awaiting_owner' => NotificationCode::MaintenanceQuoteAwaitingOwner,
            'quote_approved' => NotificationCode::MaintenanceQuoteApproved,
            'quote_rejected' => NotificationCode::MaintenanceQuoteRejected,
            'quote_approved_by_owner' => NotificationCode::MaintenanceQuoteApprovedByOwner,
            'quote_rejected_by_owner' => NotificationCode::MaintenanceQuoteRejectedByOwner,
            'quote_reopened' => NotificationCode::MaintenanceQuoteReopened,
            'completed' => NotificationCode::MaintenanceCompleted,
            'confirmed' => NotificationCode::MaintenanceConfirmed,
            'contested' => NotificationCode::MaintenanceContested,
            'auto_closed' => NotificationCode::MaintenanceAutoClosed,
            'cancelled' => NotificationCode::MaintenanceCancelled,
            'schedule_dropped' => NotificationCode::MaintenanceScheduleDropped,
            // TCK-2917
            'cancelled_with_reason' => NotificationCode::MaintenanceCancelledWithReason,
            'step_cancelled_with_reason' => NotificationCode::MaintenanceStepCancelledWithReason,
            'step' => $this->stepCode((string) $extra['status_key'], $mr, $params),
        };

        foreach (array_keys($code->params()) as $name) {
            $params[$name] ??= match ($name) {
                'property' => (string) $mr->property?->title,
                'provider' => $this->nameOf($mr->assignee ?? $event->actor),
                'amount' => NotificationRenderer::money($mr->quote_amount, $mr->quote_currency),
                default => $extra[$name] ?? '',
            };
        }

        // TCK-4074 — qui a fait le geste, quand l'avis sait le dire. « Terminée par le prestataire » et « confirmée
        // par le demandeur » sont déjà le texte de base de leur code.
        if (array_key_exists(NotificationCode::AUTEUR, $code->optionalParams())) {
            $partie = $this->partie($event->actor, $mr);
            $dejaDite = match ($code) {
                NotificationCode::MaintenanceCompleted => 'provider',
                NotificationCode::MaintenanceConfirmed => 'requester',
                default => null,
            };
            if ($partie !== null && $partie !== $dejaDite) {
                $params[NotificationCode::AUTEUR] = $partie;
            }
        }

        $this->notifications->send($recipient, $code, $params, NotificationTarget::of('maintenance', $mr->id));
    }

    /** TCK-4074 — à quel titre l'auteur a agi sur cette intervention ; `null` pour un geste du système ou de la console. */
    private function partie(?User $auteur, MaintenanceRequest $mr): ?string
    {
        if ($auteur === null) {
            return null;
        }
        $bien = $mr->property;
        $agence = $bien?->agency_id;

        return match (true) {
            $mr->assigned_to !== null && (int) $mr->assigned_to === (int) $auteur->id => 'provider',
            BailleurDuBien::est($auteur, $bien?->user_id, $agence, $bien) => 'landlord',
            $agence !== null && app(MembershipCapabilityResolver::class)->isStaffAt($auteur, (int) $agence) => 'agency',
            $mr->requester?->is($auteur) === true => 'requester',
            default => null,
        };
    }

    /**
     * L'étape que le demandeur voit passer : un code par statut, et sa variante datée quand un
     * passage est À VENIR (TCK-4052, P354.03) et que l'intervention n'est pas finie.
     *
     * @param  array<string, mixed>  $params
     */
    private function stepCode(string $status, MaintenanceRequest $mr, array &$params): NotificationCode
    {
        $scheduled = $mr->scheduled_at?->isFuture() === true && ! in_array($status, ['closed', 'cancelled', 'completed'], true);
        if ($scheduled) {
            $params['scheduled_at'] = $mr->scheduled_at->toIso8601String();
        }

        return NotificationCode::from('maintenance.step_'.$status.($scheduled ? '_scheduled' : ''));
    }

    private function nameOf(?User $user): string
    {
        if ($user === null) {
            return '';
        }

        return trim($user->first_name.' '.$user->last_name) ?: (string) $user->username;
    }
}
