<?php

namespace App\Services\Model;

use App\Events\Maintenance\MaintenanceScheduleChanged;
use App\Events\Maintenance\MaintenanceStatusChanged;
use App\Models\Enums\MaintenanceStatus;
use App\Models\MaintenanceRequest;
use App\Models\MaintenanceRescheduleRequest;
use App\Models\User;
use App\Services\Maintenance\CurrencyUnit;
use App\Services\Maintenance\MaintenanceQueue;
use App\Services\Maintenance\MaintenanceStateMachine;
use App\Services\Maintenance\OwnerApprovalThreshold;
use App\Services\Media\PrivateMediaAccess;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;

class MaintenanceRequestService
{
    /**
     * TCK-592 — les statuts dans lesquels un prestataire peut encore REFUSER, ou être désassigné à la
     * fin de sa collaboration : rien n'a commencé. `completed` n'y est pas — le travail est rendu, la
     * clôture contradictoire reste au demandeur.
     */
    /** Les états où le devis de l'ancien prestataire engageait la suite : on revient au devis. */
    private const QUOTE_RESET_FROM = [
        MaintenanceStatus::QuoteSubmitted,
        MaintenanceStatus::AwaitingOwner,
        MaintenanceStatus::Rejected,
        MaintenanceStatus::Approved,
        MaintenanceStatus::InProgress,
    ];

    public const UNSTARTED = ['open', 'acknowledged', 'assigned', 'quote_requested', 'quote_submitted', 'awaiting_owner', 'rejected', 'approved'];

    public function __construct(
        protected PrivateMediaAccess $privateMedia,
        protected MaintenanceStateMachine $machine,
    ) {}

    /**
     * TCK-592 — la table vivait ici, et une seconde dans `MaintenanceQuoteWorkflow`. Les deux
     * lisent désormais {@see MaintenanceStateMachine::TRANSITIONS}.
     */
    public function canTransitionTo(MaintenanceStatus $from, MaintenanceStatus $to): bool
    {
        return $this->machine->canTransition($from, $to);
    }

    public function transition(
        MaintenanceRequest $mr,
        MaintenanceStatus $to,
        ?User $actor = null,
        string $cause = MaintenanceStatusChanged::CAUSE_TRANSITION,
        array $context = [],
        ?string $cancellationReason = null,
    ): MaintenanceRequest {
        // P211.03 (TCK-2193) — le patron d'`accept` (TCK-1822) : la ligne relue sous verrou, la
        // table jugée sur elle, l'événement après le commit. Jugée sur le modèle reçu, la clôture
        // automatique écrasait une contestation faite pendant son passage.
        $current = DB::transaction(function () use ($mr, $to, $actor, $cancellationReason): ?MaintenanceStatus {
            $fresh = $this->lockFresh($mr);
            $current = $fresh->status ?? MaintenanceStatus::Open;

            // Idempotent when already in the target state.
            if ($current === $to) {
                return null;
            }

            $this->assertTransition($current, $to);

            // TCK-3700 (P310.09) — la relecture du coût de {@see self::complete()} : terminer par le statut
            // figeait, et facturait, un coût au-delà du plafond que le bailleur n'a pas accordé.
            if ($to === MaintenanceStatus::Completed && $actor !== null) {
                app(OwnerApprovalThreshold::class)->assertActualCostAgreed($fresh, $fresh->actual_cost, $actor->id);
            }

            $fresh->status = $to;

            if ($to === MaintenanceStatus::InProgress && $fresh->started_at === null) {
                $fresh->started_at = now();
            }

            // TCK-592 — démarrer, c'est accepter : le prestataire qui démarre sans avoir cliqué
            // « J'accepte » ne doit pas pouvoir refuser ensuite.
            if ($to === MaintenanceStatus::InProgress && $fresh->accepted_at === null
                && $actor !== null && $fresh->assigned_to === $actor->id) {
                $fresh->accepted_at = now();
            }

            if ($to === MaintenanceStatus::Completed && $fresh->completed_at === null) {
                $fresh->completed_at = now();
            }

            // TCK-2917 (ADR-0118 § 1) — le motif de qui annule, dans la même écriture que le statut.
            // Une annulation du système (bien supprimé) n'en porte pas : son code reste à l'audit.
            if ($to === MaintenanceStatus::Cancelled) {
                $reason = $cancellationReason !== null ? trim($cancellationReason) : '';
                $fresh->cancellation_reason = $reason !== '' ? $reason : null;
            }

            $fresh->save();

            return $current;
        });

        $mr->refresh();

        if ($current !== null) {
            MaintenanceStatusChanged::dispatch($mr, $current, $to, $actor, $cause, $context);
        }

        return $mr;
    }

    /**
     * P211.03, P211.04 (TCK-2193) — la ligne de la demande, relue sous `lockForUpdate`. À appeler
     * dans une transaction : c'est elle, et non le modèle lié à la route ou chargé par une tâche,
     * qui porte le statut et les gardes jugés.
     */
    public function lockFresh(MaintenanceRequest $mr): MaintenanceRequest
    {
        return MaintenanceRequest::query()
            ->whereKey($mr->getKey())
            ->lockForUpdate()
            ->firstOrFail();
    }

    /**
     * TCK-592 — un refus de la TABLE est un 422 ; un refus de l'ACTEUR est un 403, rendu avant
     * d'arriver ici par `MaintenanceRequestPolicy::transitionTo()`.
     */
    public function assertTransition(MaintenanceStatus $from, MaintenanceStatus $to): void
    {
        abort_code_unless(
            $this->machine->canTransition($from, $to),
            422,
            'maintenance.status_transition_invalid', ['from' => $from->value, 'to' => $to->value],
        );
    }

    /**
     * TCK-592 — LE chemin de l'assignation (`PATCH {assigned_to}`, création, fin d'onboarding).
     *
     * Remet `accepted_at` à `null` : une acceptation vaut pour un prestataire, pas pour la demande.
     * Le statut ne bouge pas. Sans changement de personne, rien n'est écrit ni émis.
     *
     * `$keepQuote` (TCK-1329, P121.01, décision du porteur) : la passation du portefeuille d'un
     * membre qui quitte l'agence garde le devis du partant — l'agence le reprend, elle ne le
     * redemande pas. Tout le reste du chemin (acceptation remise à nul, événement, fil) s'applique.
     *
     * TCK-3749 (P321.05) — sans remplaçant, le passage prévu tombe ({@see self::dropSchedule()}), sauf `$keepSchedule` :
     * la date vient d'être fixée dans le même envoi. D'un prestataire à l'autre, elle reste si elle est à venir ;
     * dépassée, elle tombe aussi (TCK-4052, P354.03) : le suivant héritait du retard d'un autre.
     */
    public function assign(MaintenanceRequest $mr, ?User $assignee, ?User $actor, bool $keepQuote = false, bool $keepSchedule = false): MaintenanceRequest
    {
        // TCK-592 (verif-592, M2) — assigner une demande annulée ouvrait au nouveau prestataire la
        // fiche, le fil et ses notifications.
        abort_code_if($this->machine->isTerminal($mr->status), 422, 'maintenance.terminal_request');

        $previous = $mr->assigned_to;
        if ($previous === $assignee?->id) {
            return $mr;
        }

        // verif-592 passe 2 (N6) — `completed` n'est pas terminal, mais le travail est rendu :
        // réassigner créditait le nouveau prestataire du travail de l'ancien à la confirmation.
        abort_code_if($mr->status === MaintenanceStatus::Completed, 422, 'maintenance.reassign_after_completion');

        $from = $mr->status ?? MaintenanceStatus::Open;

        $mr->assigned_to = $assignee?->id;
        $mr->accepted_at = null;
        if ($previous !== null && ! $keepQuote) {
            $this->resetQuoteOfPreviousProvider($mr, $previous);
        }
        $dropped = ! $keepSchedule && ($assignee === null || $mr->scheduled_at?->isPast()) ? self::dropSchedule($mr) : [];
        $mr->save();

        $status = $mr->status ?? MaintenanceStatus::Open;
        MaintenanceStatusChanged::dispatch(
            $mr,
            $from,
            $status,
            $actor,
            $assignee !== null ? MaintenanceStatusChanged::CAUSE_ASSIGNED : MaintenanceStatusChanged::CAUSE_UNASSIGNED,
            ['previous_assignee_id' => $previous, ...$dropped],
        );

        return $mr->refresh();
    }

    /**
     * TCK-592 (verif-592, mineur 8) — le devis est celui d'un prestataire : réassigner le remet à
     * zéro. Le nouveau démarrait sur le devis approuvé de l'ancien, sans en avoir soumis aucun.
     *
     * Le devis de l'ancien est archivé dans `metadata.previous_quotes[]` `{provider_id, amount,
     * approved_at}`, les champs du devis sont vidés, et une demande à l'étape du devis ou au-delà
     * revient en `quote_requested`. Transition retenue, écrite ici et non dans la table (comme
     * `unassignProviderFromAgency`) : de `quote_submitted`, `awaiting_owner`, `rejected`,
     * `approved` et `in_progress` vers `quote_requested`. Les pièces jointes du devis (collection
     * `quotes`) restent sur la demande.
     *
     * Passe 2 (N4) : le refus et la fin de collaboration passent aussi par ici ; ils remettent
     * ensuite la demande en `open`, au donneur d'ordre, qui choisit de redemander un devis ou non.
     */
    private function resetQuoteOfPreviousProvider(MaintenanceRequest $mr, int $previousProviderId): void
    {
        // verif-592 passe 4 (N11) — la trace de l'accord du bailleur part AVANT le retour anticipé :
        // un coût retiré entre-temps (`actual_cost` nul) la laissait couvrir le prestataire suivant.
        app(OwnerApprovalThreshold::class)->forgetOwnerCost($mr);

        // verif-592 passe 3 (N9) — le coût réel suit le devis : inscrit sous l'accord donné au
        // devis de l'ancien, il couvrait le travail du suivant.
        if ($mr->quote_submitted_at === null && $mr->actual_cost === null) {
            return;
        }

        $approved = $mr->quote_decision_at !== null && $mr->quote_rejection_reason === null;
        $metadata = $mr->metadata ?? [];
        $metadata['previous_quotes'][] = [
            'provider_id' => $previousProviderId,
            'amount' => $mr->quote_amount !== null ? (string) $mr->quote_amount : null,
            'approved_at' => $approved ? $mr->quote_decision_at?->toIso8601String() : null,
            'actual_cost' => $mr->actual_cost !== null ? (string) $mr->actual_cost : null,
        ];
        $mr->metadata = $metadata;

        $mr->forceFill([
            'quote_lines' => null,
            'quote_amount' => null,
            'quote_currency' => null,
            'quote_valid_until' => null,
            'quote_estimated_duration_days' => null,
            'quote_submitted_at' => null,
            'quote_decision_at' => null,
            'quote_decision_by_id' => null,
            'quote_rejection_reason' => null,
            'actual_cost' => null,
        ]);

        if (in_array($mr->status, self::QUOTE_RESET_FROM, true)) {
            $mr->status = MaintenanceStatus::QuoteRequested;
        }
    }

    /**
     * TCK-3749 (P321.05) — plus personne ne tiendra le passage prévu : la date est vidée. L'ancienne part dans le contexte
     * de l'événement, pour le journal et pour l'avis au demandeur.
     *
     * @return array{previous_scheduled_at?: string}
     */
    private static function dropSchedule(MaintenanceRequest $mr): array
    {
        $previous = $mr->scheduled_at;
        $mr->scheduled_at = null;

        return $previous === null ? [] : [MaintenanceStatusChanged::PREVIOUS_SCHEDULED_AT => $previous->toIso8601String()];
    }

    /**
     * TCK-4044 (P354.02) — `$readScheduledAt` : le passage que le prestataire a lu avant d'accepter, `null` s'il n'y en
     * avait aucun, `false` si l'appelant ne le dit pas. Différent de celui de l'intervention, l'accord ne porterait pas
     * sur la date qu'il engage : 409, rien n'est écrit.
     */
    public function accept(
        MaintenanceRequest $mr,
        User $provider,
        ?CarbonInterface $scheduledAt = null,
        CarbonInterface|false|null $readScheduledAt = false,
    ): MaintenanceRequest {
        // P182.07 (TCK-1822) — la ligne est relue sous verrou, et les gardes se jugent sur elle :
        // jugées sur le modèle reçu, deux acceptations simultanées passaient toutes deux et
        // émettaient deux événements. L'événement part après la transaction.
        $scheduleChanged = false;
        $mr = DB::transaction(function () use ($mr, $provider, $scheduledAt, $readScheduledAt, &$scheduleChanged): MaintenanceRequest {
            $fresh = MaintenanceRequest::query()
                ->whereKey($mr->id)
                ->lockForUpdate()
                ->firstOrFail();

            // Vérification adverse de TCK-2680 — l'autorisation (`respondToAssignment`) se juge sur
            // le modèle chargé AVANT le verrou : réassignée entre-temps, la demande s'acceptait au
            // nom de l'ancien prestataire, avec son créneau. L'assignation se relit sous verrou.
            abort_code_if($fresh->assigned_to !== $provider->id, 403, 'maintenance.no_longer_assigned');
            abort_code_if($this->machine->isTerminal($fresh->status), 422, 'maintenance.terminal_request');
            // TCK-2652 — le travail rendu ne s'accepte plus : `completed` n'est pas terminal (le
            // demandeur peut encore contester), et « J'accepte » y passait. Conflit avec l'état de la
            // ressource, d'où 409 ; `closed` et `cancelled` gardent le 422 commun des terminaux.
            abort_code_if($fresh->status === MaintenanceStatus::Completed, 409, 'maintenance.accept_after_completion');
            abort_code_if($fresh->accepted_at !== null, 422, 'maintenance.already_accepted');
            abort_code_if(
                $readScheduledAt !== false && $readScheduledAt?->getTimestamp() !== $fresh->scheduled_at?->getTimestamp(),
                409,
                'maintenance.schedule_changed_since_read',
            );
            // TCK-4059 (P359.01) — un passage prévu un jour déjà passé ne s'accepte qu'avec un nouveau créneau.
            abort_code_if($scheduledAt === null && MaintenanceQueue::slotPast($fresh->scheduled_at), 422, 'maintenance.slot_passed');

            $fresh->accepted_at = now();
            // TCK-2680 — le créneau proposé est posé dans la MÊME écriture que l'acceptation : les
            // deux ou rien. Même règle d'annonce que le `PATCH` (TCK-2012) : la même heure renvoyée
            // n'est pas un passage déplacé.
            // TCK-2700 — l'instant est ramené au fuseau de l'application par la conversion partagée
            // avec le `PATCH` : le cast `datetime` écrit l'heure murale reçue sans convertir son décalage.
            if ($scheduledAt !== null) {
                $fresh->scheduled_at = MaintenanceRequest::scheduledInstant($scheduledAt);
                $scheduleChanged = $fresh->isDirty('scheduled_at');
            }
            $fresh->save();

            // TCK-2917 (ADR-0118 § 3) — le créneau proposé à l'acceptation répond à la demande en attente.
            if ($scheduleChanged) {
                MaintenanceRescheduleRequest::closeFor($fresh, $provider);
            }

            return $fresh;
        });

        $status = $mr->status ?? MaintenanceStatus::Open;
        MaintenanceStatusChanged::dispatch($mr, $status, $status, $provider, MaintenanceStatusChanged::CAUSE_ACCEPTED);
        // TCK-2680 — le créneau s'annonce à toutes les parties sauf l'auteur, par le chemin du `PATCH`.
        if ($scheduleChanged) {
            MaintenanceScheduleChanged::dispatch($mr, $provider);
        }

        return $mr->refresh();
    }

    /**
     * TCK-592 — refuser, tant que rien n'est accepté ni démarré : la demande revient au donneur
     * d'ordre (`assigned_to = null`, `open`), et le motif est tracé.
     */
    public function decline(MaintenanceRequest $mr, User $provider, string $reason): MaintenanceRequest
    {
        // TCK-4102 — relue sous verrou, comme l'acceptation : sur une copie périmée, un refus parti après une
        // réattribution effaçait le nouveau prestataire, et un refus parti avec une acceptation l'emportait.
        [$mr, $current, $dropped] = DB::transaction(function () use ($mr, $provider): array {
            $fresh = $this->lockFresh($mr);
            $current = $fresh->status ?? MaintenanceStatus::Open;

            abort_code_if($fresh->assigned_to !== $provider->id, 403, 'maintenance.no_longer_assigned');
            abort_code_if(
                $fresh->accepted_at !== null || ! in_array($current->value, self::UNSTARTED, true),
                422,
                'maintenance.decline_after_accept',
            );

            // verif-592 passe 2 (N4) — le devis du prestataire qui refuse part avec lui, comme à la
            // réassignation : archivé, et l'accord du bailleur avec.
            $this->resetQuoteOfPreviousProvider($fresh, $provider->id);
            $fresh->assigned_to = null;
            $fresh->accepted_at = null;
            $fresh->status = MaintenanceStatus::Open;
            $dropped = self::dropSchedule($fresh);
            $fresh->save();

            return [$fresh, $current, $dropped];
        });

        activity()
            ->performedOn($mr)
            ->causedBy($provider)
            ->event('maintenance.declined')
            ->withProperties(['reason' => $reason, 'from' => $current->value])
            ->log('maintenance.declined');

        MaintenanceStatusChanged::dispatch(
            $mr,
            $current,
            MaintenanceStatus::Open,
            $provider,
            MaintenanceStatusChanged::CAUSE_DECLINED,
            ['reason' => $reason, 'previous_assignee_id' => $provider->id, ...$dropped],
        );

        return $mr->refresh();
    }

    /**
     * TCK-592 — fin d'une collaboration : les interventions non démarrées ET en cours du
     * prestataire dans cette agence reviennent au donneur d'ordre (`open`, sans assigné), une
     * par une, chacune avec son événement. `completed` reste en l'état : le travail est rendu.
     *
     * @return int le nombre d'interventions désassignées
     */
    public function unassignProviderFromAgency(User $provider, int $agencyId, ?User $actor): int
    {
        $requests = MaintenanceRequest::query()
            ->where('assigned_to', $provider->id)
            ->whereIn('status', [...self::UNSTARTED, MaintenanceStatus::InProgress->value])
            ->whereHas('property', fn ($q) => $q->where('agency_id', $agencyId))
            ->get();

        foreach ($requests as $mr) {
            DB::transaction(function () use ($mr, $provider, $actor): void {
                $from = $mr->status ?? MaintenanceStatus::Open;
                // verif-592 passe 2 (N4) — même remise à zéro que la réassignation : le suivant
                // partait du devis de l'ancien, et l'accord du bailleur couvrait son coût réel.
                $this->resetQuoteOfPreviousProvider($mr, $provider->id);
                $mr->assigned_to = null;
                $mr->accepted_at = null;
                $mr->status = MaintenanceStatus::Open;
                // TCK-4048 — rien n'est plus commencé : la date du partant resterait celle du suivant, que `transition()` n'écrase pas.
                $mr->started_at = null;
                $dropped = self::dropSchedule($mr);
                $mr->save();

                MaintenanceStatusChanged::dispatch(
                    $mr,
                    $from,
                    MaintenanceStatus::Open,
                    $actor,
                    MaintenanceStatusChanged::CAUSE_UNASSIGNED,
                    ['previous_assignee_id' => $provider->id, ...$dropped],
                );
            });
        }

        return $requests->count();
    }

    /**
     * TCK-4052 (P354.07) — les passages encore À VENIR d'un prestataire dans une agence, du plus proche au plus lointain :
     * ce que l'agence lit avant de le mettre en pause. Mêmes états que {@see self::unassignProviderFromAgency()}.
     *
     * @return Builder<MaintenanceRequest>
     */
    public function passagesAVenir(int $providerId, int $agencyId): Builder
    {
        return MaintenanceRequest::query()
            ->where('assigned_to', $providerId)
            ->whereIn('status', [...self::UNSTARTED, MaintenanceStatus::InProgress->value])
            ->where('scheduled_at', '>', now())
            ->whereHas('property', fn ($q) => $q->where('agency_id', $agencyId))
            ->orderBy('scheduled_at')
            ->orderBy('id');
    }

    /**
     * @param  array<string,mixed>  $data
     * @param  array<int,UploadedFile>  $photos
     */
    public function complete(MaintenanceRequest $mr, array $data, array $photos = [], ?User $actor = null): MaintenanceRequest
    {
        // P211.03 (TCK-2193) — table, coût et accord du bailleur jugés sur la ligne relue sous verrou.
        $current = DB::transaction(function () use ($mr, $data, $photos, $actor): MaintenanceStatus {
            $fresh = $this->lockFresh($mr);
            $current = $fresh->status ?? MaintenanceStatus::Open;

            $this->assertTransition($current, MaintenanceStatus::Completed);

            // TCK-592 (verif-592, M1) — seul le donneur d'ordre porte un coût ici (403 au FormRequest),
            // et au-delà du plafond du bailleur, c'est l'accord du bailleur qui s'applique.
            $cost = $data['cost'] ?? $data['actual_cost'] ?? null;
            // verif-592 passe 2 (N5) — arrondi à l'unité de la devise avant d'être comparé ou écrit.
            $cost = $cost !== null ? CurrencyUnit::cost($fresh, $cost) : null;
            // verif-592 passe 3 (N8, N9) — sans coût fourni, celui déjà inscrit est REJUGÉ : un coût
            // posé sous un accord qui n'existe plus (refusé, ou donné au devis d'un autre prestataire)
            // ne se fige pas à la fin des travaux.
            $judged = $cost ?? ($fresh->actual_cost !== null ? (string) $fresh->actual_cost : null);
            if ($judged !== null && $actor !== null) {
                app(OwnerApprovalThreshold::class)->assertActualCostAgreed($fresh, $judged, $actor->id);
            }

            $fresh->status = MaintenanceStatus::Completed;
            $fresh->completed_at = now();

            if (array_key_exists('resolution_notes', $data) && $data['resolution_notes'] !== null) {
                $fresh->resolution_notes = $data['resolution_notes'];
            }

            if ($cost !== null) {
                $fresh->actual_cost = $cost;
                if ($actor !== null) {
                    app(OwnerApprovalThreshold::class)->recordOwnerCost($fresh, $cost, $actor->id);
                }
            }

            $fresh->save();

            foreach ($photos as $photo) {
                $fresh->addMedia($photo)->toMediaCollection('completion_photos');
            }

            return $current;
        });

        $mr->refresh();

        MaintenanceStatusChanged::dispatch(
            $mr,
            $current,
            MaintenanceStatus::Completed,
            $actor,
            MaintenanceStatusChanged::CAUSE_COMPLETED,
        );

        return $mr;
    }

    /**
     * TCK-592 (P10) — clôture contradictoire. Le demandeur confirme (`closed`) ; sans réponse,
     * `maintenance:auto-close` clôt avec un acteur nul et la cause `auto_closed`.
     */
    public function confirmResolution(
        MaintenanceRequest $mr,
        ?User $actor,
        string $cause = MaintenanceStatusChanged::CAUSE_CONFIRMED,
        array $context = [],
    ): MaintenanceRequest {
        return $this->transition($mr, MaintenanceStatus::Closed, $actor, $cause, $context);
    }

    /**
     * TCK-592 (P10) — le demandeur conteste : la demande repart `in_progress` chez le même
     * prestataire. `completed_at` est remis à nul : le délai de clôture automatique repart de la
     * PROCHAINE fin des travaux, pas de celle qui vient d'être contestée.
     *
     * @param  array<int,UploadedFile>  $photos
     */
    public function contestResolution(MaintenanceRequest $mr, User $actor, string $comment, array $photos = []): MaintenanceRequest
    {
        // P211.03 (TCK-2193) — la table jugée sur la ligne relue sous verrou : une contestation
        // ne rouvre pas une demande close entre-temps.
        $current = DB::transaction(function () use ($mr, $photos): MaintenanceStatus {
            $fresh = $this->lockFresh($mr);
            $current = $fresh->status ?? MaintenanceStatus::Open;
            $this->assertTransition($current, MaintenanceStatus::InProgress);

            $fresh->status = MaintenanceStatus::InProgress;
            $fresh->completed_at = null;
            $fresh->save();

            foreach ($photos as $photo) {
                $fresh->addMedia($photo)->toMediaCollection('photos');
            }

            return $current;
        });

        $mr->refresh();

        activity()
            ->performedOn($mr)
            ->causedBy($actor)
            ->event('maintenance.contested')
            ->withProperties(['comment' => $comment])
            ->log('maintenance.contested');

        MaintenanceStatusChanged::dispatch(
            $mr,
            $current,
            MaintenanceStatus::InProgress,
            $actor,
            MaintenanceStatusChanged::CAUSE_CONTESTED,
            ['comment' => $comment],
        );

        return $mr->refresh();
    }

    /**
     * TCK-3264 (P272.10) — le lot entier, ou rien : une panne à la deuxième photo gardait la première,
     * et le même lot renvoyé la doublait.
     *
     * @param  array<int,UploadedFile>  $photos
     */
    public function addPhotos(MaintenanceRequest $mr, array $photos, string $collection = 'photos'): array
    {
        return DB::transaction(function () use ($mr, $photos, $collection): array {
            $added = [];
            foreach ($photos as $photo) {
                $media = $mr->addMedia($photo)->toMediaCollection($collection);
                $added[] = [
                    'id' => $media->id,
                    // URL d'API signée (TCK-538) : `photos` et `completion_photos` sont privées,
                    // `getUrl()` ne serait servie par personne. Émise dans une réponse autorisée.
                    'url' => $this->privateMedia->signedUrl($media),
                    'collection' => $collection,
                ];
            }

            return $added;
        });
    }
}
