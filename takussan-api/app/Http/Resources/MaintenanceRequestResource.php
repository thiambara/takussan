<?php

namespace App\Http\Resources;

use App\Http\Resources\Bases\BaseResource;
use App\Models\Enums\MaintenanceStatus;
use App\Models\MaintenanceQuoteAlternative;
use App\Models\MaintenanceRequest;
use App\Models\User;
use App\Policies\MaintenanceRequestPolicy;
use App\Services\Maintenance\AgencyResponseTime;
use App\Services\Maintenance\InvitesDeLIntervention;
use App\Services\Maintenance\MaintenanceQueue;
use App\Services\Maintenance\MaintenanceQuoteWorkflow;
use App\Services\Maintenance\MaintenanceStateMachine;
use App\Services\Maintenance\OwnerApprovalThreshold;
use App\Services\Maintenance\OwnerReminder;
use App\Services\Media\PrivateMediaAccess;
use App\Services\Model\MaintenanceRequestService;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Routing\Route;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class MaintenanceRequestResource extends BaseResource
{
    /**
     * TCK-592 (P13) — le prix négocié est une affaire entre le prestataire et les donneurs d'ordre :
     * le demandeur locataire ne reçoit plus les `quote_*` — clés ABSENTES, pas nulles. Retirées à
     * la main plutôt que par `mergeWhen()` : les contrôleurs appellent `toArray()` directement, qui
     * ne résout pas les valeurs conditionnelles.
     */
    private const QUOTE_FIELDS = [
        'quote_amount', 'quote_currency', 'quote_submitted_at', 'quote_decision_at',
        'quote_decision_by_id', 'quote_rejection_reason', 'quote_decision_by',
        'quote_lines', 'quote_valid_until', 'quote_estimated_duration_days', 'quote_version',
    ];

    /**
     * TCK-2652 (décision famille 4 n° 6a, amendement de §1.8) — l'estimation et le coût réel suivent
     * le devis : servis au donneur d'ordre, au bailleur du bien et au prestataire assigné, jamais au
     * demandeur locataire. Clés absentes, comme {@see self::QUOTE_FIELDS}.
     */
    private const COST_FIELDS = ['estimated_cost', 'actual_cost'];

    /**
     * TCK-2958 (ADR-0128 § 3) — la carte du fil relit la demande pour son lecteur, hors de la route de
     * la demande : `abilities` seul y est rendu (pas le détail entier — médias, fil, créneau, mise en
     * concurrence —, une batterie de requêtes par carte que la carte ne montre pas).
     */
    private bool $gestes = false;

    /** TCK-2982 — le bloc `access` hors de la route de la demande (réponse d'un lien d'action). */
    private bool $acces = false;

    public function avecAcces(): static
    {
        $this->acces = true;

        return $this;
    }

    public function avecGestes(): static
    {
        $this->gestes = true;

        return $this;
    }

    public function toArray(Request $request): array
    {
        // TCK-3249 — `refresh()` a pu remettre à nul le bien supprimé d'une intervention encore suivie.
        if ($this->resource->relationLoaded('property')) {
            $this->resource->bienSuivi();
        }

        $data = [
            'id' => $this->id,
            'property_id' => $this->property_id,
            'lease_id' => $this->lease_id,
            'requester_id' => $this->requester_id,
            'assigned_to' => $this->assigned_to,
            'title' => $this->title,
            'description' => $this->description,
            'category' => $this->category?->value,
            'priority' => $this->priority?->value,
            'status' => $this->status?->value,
            'estimated_cost' => $this->estimated_cost !== null ? (float) $this->estimated_cost : null,
            'actual_cost' => $this->actual_cost !== null ? (float) $this->actual_cost : null,
            'quote_amount' => $this->quote_amount !== null ? (float) $this->quote_amount : null,
            'quote_currency' => $this->quote_currency,
            'quote_submitted_at' => $this->iso($this->quote_submitted_at),
            'quote_decision_at' => $this->iso($this->quote_decision_at),
            'quote_decision_by_id' => $this->quote_decision_by_id,
            'quote_rejection_reason' => $this->quote_rejection_reason,
            'quote_lines' => $this->quote_lines,
            'quote_valid_until' => $this->calendarDate($this->quote_valid_until),
            'quote_estimated_duration_days' => $this->quote_estimated_duration_days,
            // P367.02 — ce que renvoie qui approuve ou refuse (`expected_version`).
            'quote_version' => $this->resource->versionDuDevis(),
            'scheduled_at' => $this->iso($this->scheduled_at),
            'started_at' => $this->iso($this->started_at),
            'completed_at' => $this->iso($this->completed_at),
            'resolution_notes' => $this->resolution_notes,
            'accepted_at' => $this->iso($this->accepted_at),
            // TCK-2786 — la dernière relance du bailleur (« Relancé il y a … ») ; au donneur d'ordre seul.
            'owner_reminded_at' => $this->iso($this->owner_reminded_at),
            // TCK-2917 (ADR-0118 § 1) — le motif de qui a annulé : à tout lecteur de la demande.
            'cancellation_reason' => $this->cancellation_reason,
            'access_instructions' => $this->access_instructions,
            // TCK-2900 (ADR-0113 § 4) — la demande porte-t-elle une note vocale ? Le fichier, lui, n'est
            // servi qu'au détail (`media.voice_note`). En liste : la sous-requête `withVoiceNoteFlag`.
            'has_voice_note' => $this->resource->hasVoiceNote(),
            'property' => $this->whenLoaded('property', fn () => $this->propertySummary()),
            'requester' => $this->whenLoaded('requester', fn () => $this->requesterSummary($request->user(), $this->isDetailRequest($request))),
            'assignee' => $this->whenLoaded('assignee', fn () => $this->userSummary($this->assignee)),
            'quote_decision_by' => $this->whenLoaded('quoteDecisionBy', fn () => $this->userSummary($this->quoteDecisionBy)),
            'created_at' => $this->iso($this->created_at),
        ];

        // TCK-2652 — la file d'attente de la ligne, sans requête ({@see MaintenanceQueue::describe()}).
        $queue = MaintenanceQueue::describe($this->resource);
        $data['file'] = $queue['file'];
        $data['waiting_on'] = $queue['waiting_on'];
        $data['waiting_since'] = $this->iso($queue['waiting_since']);
        $data['slot_overdue_days'] = $queue['slot_overdue_days'];
        $data['auto_close_at'] = $this->iso($queue['auto_close_at']);

        $user = $request->user();
        // TCK-900 (P20.02) — une fois par ligne, et l'agence du personnel une fois par requête.
        $isPrincipal = $this->isPrincipal($user);

        if (! $this->seesQuote($user, $isPrincipal)) {
            $data = array_diff_key($data, array_flip([...self::QUOTE_FIELDS, ...self::COST_FIELDS]));
        }

        // Les consignes d'accès s'écrivent par le donneur d'ordre et se lisent, par le prestataire,
        // dans le bloc `access` — jamais par le demandeur.
        if (! $isPrincipal) {
            unset($data['access_instructions'], $data['owner_reminded_at']);
        }

        if ($user !== null && $this->isDetailRequest($request)) {
            $data['media'] = $this->mediaBlock($user);
            $data['conversation_id'] = $this->conversationIdFor($user);
            $data['abilities'] = $this->droits($this->abilitiesBlock($user), lecteur: $user);
            $data['agency_suspension'] = $this->agenceSuspendue($user);
            // TCK-2654 (décision 1a) — le plafond de travaux du bailleur (ADR-0037), pour que l'écran du
            // devis le rappelle : servi au seul donneur d'ordre (le bailleur du bien, le personnel de
            // son agence), jamais au locataire, au prestataire, à un autre bailleur ni à une autre
            // agence — clé ABSENTE. Au détail seulement : une lecture par demande.
            if ($isPrincipal) {
                // TCK-4065 — dans une autre devise que le devis, le plafond ne se compare pas : il ne se montre pas à côté.
                $plafond = app(OwnerApprovalThreshold::class);
                $threshold = $plafond->comparable($this->resource) ? $plafond->of($this->resource) : null;
                $data['owner_approval_threshold'] = $threshold !== null ? (float) $threshold : null;
            }
            // TCK-2911 (ADR-0120 § 3) — la mise en concurrence : aux seuls donneurs d'ordre (bailleur du
            // bien, personnel de l'agence). Clé ABSENTE pour tout prestataire, l'assigné compris (le prix
            // d'un concurrent n'est pas le sien), et pour le demandeur. Au détail : une requête.
            if ($isPrincipal) {
                $data['quote_alternatives'] = $this->quoteAlternativesBlock();
            }
            // P305.05 (TCK-3593) — les prestataires invités pour cette demande et leur état : à qui la gère dans l'agence.
            // Clé ABSENTE pour le locataire, le bailleur et tout prestataire.
            if ($user->can('viewInvitedProviders', $this->resource)) {
                $data['invited_providers'] = app(InvitesDeLIntervention::class)->de($this->resource);
            }
            if ($this->opensAccess($user)) {
                $data['access'] = $this->accessBlock();
            }
            // TCK-2917 (ADR-0118 § 3) — la demande de créneau en attente du demandeur, au demandeur, au
            // prestataire assigné et aux donneurs d'ordre (tout lecteur de la demande).
            $data['pending_reschedule_request'] = $this->pendingRescheduleBlock();
            // TCK-2917 (ADR-0118 § 5) — le délai de prise en charge médian de l'agence du bien.
            $data['maintenance_response_minutes'] = app(AgencyResponseTime::class)->minutesFor($this->resource->bienSuivi()?->agency_id);
        } elseif ($user !== null && $this->gestes) {
            // TCK-2958 — la carte du fil : les gestes de CE lecteur, le même bloc que le détail.
            $data['abilities'] = $this->droits($this->abilitiesBlock($user), lecteur: $user);
            $data['agency_suspension'] = $this->agenceSuspendue($user);
        }
        // TCK-2982 (ADR-0132 § 5) — la réponse d'un lien d'action (`POST /api/a/{token}`) n'est pas la route de la
        // demande : elle donne quand même au prestataire qui vient d'accepter l'adresse et le contact sur place,
        // sous la MÊME condition que le détail (`opensAccess`).
        if ($user !== null && $this->acces && ! array_key_exists('access', $data) && $this->opensAccess($user)) {
            $data['access'] = $this->accessBlock();
        }

        return $data;
    }

    /**
     * TCK-592 — `media`, `access` et `abilities` ne sont rendus que pour LA demande de la route
     * (`GET …/{id}` et chaque geste qui la renvoie) : sur une liste, ce serait une requête de
     * médias et une batterie de policies par ligne.
     */
    private function isDetailRequest(Request $request): bool
    {
        // `hasParameter()` et non `route('…')` : une route non liée (ressource rendue hors requête
        // HTTP, inventaires de tests) lève sur `parameters()`.
        $route = $request->route();
        if (! $route instanceof Route || ! $route->hasParameter('maintenanceRequest')) {
            return false;
        }

        $routed = $route->parameter('maintenanceRequest');

        return $routed instanceof MaintenanceRequest && $routed->is($this->resource);
    }

    /**
     * TCK-592 (P7) — les pièces de la demande, en URL d'API signées (`PrivateMediaAccess`, seule
     * sortie d'un fichier privé). `quotes` au prestataire assigné et aux donneurs d'ordre seulement.
     *
     * TCK-2088 (P180.02) — `thumbnail_url` sert la vignette des photos à la galerie, `url`
     * l'original au clic ; l'original tant que la file ne l'a pas produite, et toujours pour un devis.
     *
     * @return array<string, mixed>
     */
    private function mediaBlock(User $user): array
    {
        $collections = ['photos', 'before_photos', 'completion_photos'];
        if ($this->seesQuote($user)) {
            $collections[] = 'quotes';
        }

        $access = app(PrivateMediaAccess::class);
        $block = [];
        foreach ($collections as $collection) {
            $block[$collection] = $this->resource->getMedia($collection)
                ->map(fn (Media $media): array => [
                    'id' => $media->id,
                    'name' => $media->file_name,
                    'mime_type' => $media->mime_type,
                    'size' => $media->size,
                    'url' => $url = $access->signedUrl($media),
                    'thumbnail_url' => $access->signedConversionUrl($media, 'thumbnail') ?? $url,
                    'created_at' => $this->iso($media->created_at),
                ])
                ->values()
                ->all();
        }

        // TCK-2900 (ADR-0113 § 4) — la note vocale du signalement : les lecteurs de `photos`, ni plus
        // ni moins (ce bloc entier) ; un objet `{id, url, duration, mime_type}` ou `null`.
        $block['voice_note'] = $this->resource->voiceNoteBlock();

        return $block;
    }

    /**
     * TCK-592 (P6) — rue, coordonnées et téléphone du demandeur : au seul prestataire assigné,
     * APRÈS acceptation, tant que la demande n'est ni close ni annulée.
     */
    private function opensAccess(User $user): bool
    {
        return $this->assigned_to !== null
            && $this->assigned_to === $user->id
            && $this->accepted_at !== null
            && ! in_array($this->status, [MaintenanceStatus::Closed, MaintenanceStatus::Cancelled], true)
            && $user->can('actAsProvider', $this->resource);
    }

    /** @return array<string, mixed> */
    private function accessBlock(): array
    {
        $address = $this->resource->bienSuivi()?->address;

        return [
            'street' => $address?->street,
            'quarter' => $address?->neighborhood,
            'city' => $address?->city,
            'latitude' => $address?->latitude !== null ? (float) $address->latitude : null,
            'longitude' => $address?->longitude !== null ? (float) $address->longitude : null,
            'requester_phone' => $this->requester?->phone,
            'instructions' => $this->access_instructions,
        ];
    }

    /**
     * TCK-592 — « le serveur dit ce qui est permis » : chaque bouton du front naît d'ici, jamais
     * d'une table de transitions recopiée. `transitions` ne liste que les cibles de `PUT …/status`
     * que CET utilisateur peut demander ; les autres gestes ont leur drapeau.
     *
     * @return array<string, mixed>
     */
    private function abilitiesBlock(User $user): array
    {
        $mr = $this->resource;
        $machine = app(MaintenanceStateMachine::class);
        $status = $mr->status ?? MaintenanceStatus::Open;
        $terminal = $machine->isTerminal($status);
        $isProvider = $user->can('actAsProvider', $mr);
        // TCK-2652 — ni sur une demande rendue (`completed`) : « J'accepte » s'y affichait, le serveur
        // refuse désormais ce geste (409). Même ensemble que la file `a_accepter`.
        $canRespond = ! in_array($status, MaintenanceQueue::NOT_ACCEPTABLE, true)
            && $user->can('respondToAssignment', $mr) && $mr->accepted_at === null;

        $decidesQuote = $user->can('decideQuote', $mr) && in_array($status, MaintenanceStateMachine::AWAITING_QUOTE_DECISION, true);

        // Mêmes portes que `UpdateStatusMaintenanceRequestRequest::authorize()` : `update` PUIS
        // (acteur, cible). Le demandeur n'a pas `update` : il confirme par son propre geste.
        $transitions = collect($user->can('update', $mr) ? $machine->targetsFrom($mr) : [])
            ->filter(fn (MaintenanceStatus $to): bool => $machine->isGeneric($status, $to)
                && $user->can('transitionTo', [$mr, $to]))
            ->map(fn (MaintenanceStatus $to): string => $to->value)
            ->values()
            ->all();

        return [
            'can_manage_quotes' => $user->can('manageQuotes', $mr),
            'can_request_quote' => $user->can('manageQuotes', $mr)
                && $machine->canTransition($status, MaintenanceStatus::QuoteRequested),
            // ADR-0037 — en `awaiting_owner`, seul le bailleur du bien tranche : `decideQuote` le dit.
            'can_decide_quote' => $decidesQuote,
            // TCK-4059 (P359.02) — un devis expiré se refuse encore, il ne s'approuve plus.
            'can_approve_quote' => $decidesQuote && ! MaintenanceQuoteWorkflow::expired($mr),
            // TCK-3712 — la décision se reprend tant que les travaux n'ont pas commencé.
            'can_reopen_quote' => in_array($status, MaintenanceStateMachine::REOPENABLE_QUOTE, true) && $user->can('reopenQuote', $mr),
            'can_view_quote_pdf' => $mr->quote_submitted_at !== null && $user->can('viewQuote', $mr),
            'can_submit_quote' => $isProvider
                && in_array($status, [MaintenanceStatus::QuoteRequested, MaintenanceStatus::Rejected], true),
            'can_accept' => $canRespond,
            'can_decline' => $canRespond && in_array($status->value, MaintenanceRequestService::UNSTARTED, true),
            // TCK-2010 (P184.02) — faux sur `completed` aussi : `assign()` y refuse toute réassignation
            // (`maintenance.reassign_after_completion`), et le bloc menait à ce 422.
            'can_assign' => ! $terminal && $status !== MaintenanceStatus::Completed && $user->can('actAsPrincipal', $mr),
            'can_complete' => $user->can('transitionTo', [$mr, MaintenanceStatus::Completed]),
            'can_upload_before_photos' => ! $terminal && $isProvider && $mr->accepted_at !== null,
            'can_confirm_resolution' => $user->can('respondToResolution', [$mr, MaintenanceStatus::Closed]),
            'can_contest_resolution' => $user->can('respondToResolution', [$mr, MaintenanceStatus::InProgress]),
            // TCK-2786 — « Relancer le bailleur » : l'acteur (`remindOwner`), puis le statut, la cadence
            // et le bailleur joignable, que `OwnerReminder::remind()` rejuge sous le verrou.
            'can_remind_owner' => $user->can('remindOwner', $mr) && app(OwnerReminder::class)->possible($mr),
            'can_view_journal' => $user->can('viewJournal', $mr),
            // TCK-2917 (ADR-0118 § 3) — « Changer le créneau » du demandeur.
            'can_request_reschedule' => $user->can('requestReschedule', $mr),
            // TCK-4052 — « Fixer ce créneau » sur une demande en attente : la règle du `PATCH {scheduled_at}`.
            'can_set_schedule' => ! $terminal && $status !== MaintenanceStatus::Completed && $user->can('setSchedule', $mr),
            'transitions' => $transitions,
        ];
    }

    /**
     * TCK-592 (P19) — « Discuter » : le fil de l'intervention, si l'utilisateur y participe encore.
     */
    private function conversationIdFor(User $user): ?int
    {
        // TCK-2372 (P250.03) — le fil se lit par la relation seule.
        $conversation = $this->resource->conversation()->first();
        if ($conversation === null) {
            return null;
        }

        $isParticipant = $conversation->participants()
            ->where('users.id', $user->id)
            ->wherePivotNull('left_at')
            ->exists();

        return $isParticipant ? $conversation->id : null;
    }

    /**
     * TCK-900 (P20.02) — l'agence du personnel est lue une fois par requête et par utilisateur,
     * comme `LeaseResource` et `CustomerResource` : sur une liste, chaque ligne la résolvait deux
     * fois, à quatre requêtes de profil chacune.
     */
    private function isPrincipal(?User $user): bool
    {
        if ($user === null) {
            return false;
        }

        $request = request();
        $key = 'maintenance_request_resource.staff_agency_id.'.$user->id;

        return MaintenanceRequestPolicy::isPrincipalFor($user, $this->resource->bienSuivi(), function () use ($request, $user, $key): ?int {
            if (! $request->attributes->has($key)) {
                $request->attributes->set($key, $user->staffAgencyId());
            }

            return $request->attributes->get($key);
        });
    }

    /**
     * Le prestataire assigné et les donneurs d'ordre (bailleur du bien, équipe de l'agence).
     */
    private function seesQuote(?User $user, ?bool $isPrincipal = null): bool
    {
        if ($user === null) {
            return false;
        }

        return ($this->assigned_to !== null && $this->assigned_to === $user->id)
            || ($isPrincipal ?? $this->isPrincipal($user));
    }

    private function propertySummary(): ?array
    {
        $property = $this->property;
        if ($property === null) {
            return null;
        }

        $address = $property->relationLoaded('address') ? $property->address : null;
        $parts = array_filter([
            $address?->neighborhood,
            $address?->city,
            $address?->region,
            $address?->country,
        ], fn ($value) => $value !== null && $value !== '');

        return [
            'id' => $property->id,
            'title' => $property->title,
            'slug' => $property->slug,
            'location' => [
                'full' => $parts === [] ? null : implode(', ', $parts),
                'quarter' => $address?->neighborhood,
                'city' => $address?->city,
                'region' => $address?->region,
                'country' => $address?->country,
            ],
            // P328.07 — `currency` : celle du coût réel et du plafond de travaux, que rien n'enregistre à côté d'eux.
            'agency' => $property->relationLoaded('agency') && $property->agency !== null
                ? ['id' => $property->agency->id, 'name' => $property->agency->name, 'currency' => $this->enumValue($property->agency->currency)]
                : null,
        ];
    }

    /**
     * TCK-592 (verif-592, mineur 9) — l'e-mail du demandeur suit son téléphone (P6) : au prestataire
     * assigné, seulement APRÈS acceptation. `include=requester` le lui rendait avant.
     */
    private function requesterSummary(?User $viewer, bool $detail = false): ?array
    {
        $summary = $this->userSummary($this->requester);

        // TCK-2917 (ADR-0118 § 2) — « Appeler » / « WhatsApp » : le téléphone du demandeur au seul
        // personnel actif de l'agence du bien (lecteur du bail à ce titre, règle de TCK-2637), au
        // détail. Clé absente pour le bailleur, un prestataire, une autre agence, et sur une liste.
        if ($summary !== null && $viewer !== null && $detail
            && MaintenanceRequestPolicy::isTeamPrincipalFor($viewer, $this->resource->bienSuivi())) {
            $summary['phone'] = $this->requester?->phone;
        }

        if ($summary !== null && $viewer !== null
            && $this->assigned_to === $viewer->id
            && $this->requester_id !== $viewer->id
            && ! $this->isPrincipal($viewer)
            && ! $this->opensAccess($viewer)) {
            unset($summary['email']);
        }

        return $summary;
    }

    /**
     * TCK-2917 (ADR-0118 § 3) — la demande de créneau en attente : les instants proposés, le mot, la date.
     *
     * @return array{id: int, proposed_slots: list<?string>, note: ?string, requested_at: ?string}|null
     */
    private function pendingRescheduleBlock(): ?array
    {
        // Une demande close, annulée ou rendue n'attend plus de créneau.
        $status = $this->status ?? MaintenanceStatus::Open;
        if ($status === MaintenanceStatus::Completed || app(MaintenanceStateMachine::class)->isTerminal($status)) {
            return null;
        }

        $pending = $this->resource->pendingRescheduleRequest()->first();
        if ($pending === null) {
            return null;
        }

        return [
            'id' => $pending->id,
            'proposed_slots' => array_values(array_map(
                fn (mixed $slot): ?string => is_string($slot) ? $this->iso(CarbonImmutable::parse($slot)) : null,
                $pending->proposed_slots ?? [],
            )),
            'note' => $pending->note,
            'requested_at' => $this->iso($pending->created_at),
        ];
    }

    /**
     * TCK-2911 (ADR-0120 § 3) — les devis consultés et non retenus, leur pièce en URL d'API signée.
     *
     * @return list<array<string, mixed>>
     */
    private function quoteAlternativesBlock(): array
    {
        $access = app(PrivateMediaAccess::class);

        return $this->resource->quoteAlternatives()->with(['provider:id,first_name,last_name,username', 'media'])->get()
            ->map(function (MaintenanceQuoteAlternative $alternative) use ($access): array {
                $media = $alternative->getFirstMedia('quote');

                return [
                    'id' => $alternative->id,
                    'provider_id' => $alternative->provider_id,
                    'provider_name' => $alternative->provider !== null
                        ? (trim($alternative->provider->first_name.' '.$alternative->provider->last_name) ?: $alternative->provider->username)
                        : $alternative->provider_name,
                    'amount' => (float) $alternative->amount,
                    'currency' => $alternative->currency?->value ?? 'XOF',
                    'file' => $media instanceof Media ? [
                        'id' => $media->id,
                        'name' => $media->file_name,
                        'mime_type' => $media->mime_type,
                        'url' => $access->signedUrl($media),
                    ] : null,
                    'created_at' => $this->iso($alternative->created_at),
                ];
            })
            ->values()
            ->all();
    }

    private function userSummary(?User $user): ?array
    {
        if ($user === null) {
            return null;
        }

        $name = trim($user->first_name.' '.$user->last_name) ?: $user->username;

        return [
            'id' => $user->id,
            'name' => $name,
            'email' => $user->email,
            'username' => $user->username,
        ];
    }
}
