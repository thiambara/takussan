<?php

namespace App\Services\Profiles;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\ServiceProviderProfileStatus;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\User;
use App\Services\Invitation\InvitationService;
use App\Services\Membership\AdminsDeLAgence;
use App\Services\Model\MaintenanceRequestService;
use App\Services\Model\NotificationService;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;

/**
 * TCK-592 — le cycle de vie d'une collaboration prestataire ↔ agence.
 *
 * Aucun endpoint ne mettait fin à une collaboration (`routes/api/me.php` : lecture seule), et rien ne
 * lisait `ended` : la fin n'existait pas. Trois gestes :
 *
 *  - **pause** (agence) : `paused` + `metadata.paused_by` / `paused_at`. La fin d'onboarding ne lève
 *    JAMAIS une pause qui porte `paused_by` — seule une invitation en attente (`paused` sans
 *    `paused_by`) s'active en fin d'onboarding. Elle révoque les invitations encore ouvertes de CETTE agence
 *    (TCK-3904) : seule une invitation envoyée ou renvoyée après elle rouvre la collaboration ;
 *  - **reprise** (agence) : `active`, depuis `paused` ou `ended` — la même ligne, jamais une seconde. Une fin posée
 *    par le PRESTATAIRE ne se reprend pas ainsi (TCK-3906) : il faut une invitation, qu'il accepte ;
 *  - **fin** (agence ou prestataire) : `ended` + `ended_at`, l'auteur dans `metadata.ended_by`, **jamais `delete()`**. Les interventions
 *    non démarrées ou en cours du prestataire dans cette agence reviennent au donneur d'ordre.
 */
class ServiceProviderCollaborationService
{
    /** Ce qu'une pause ou une fin écrit dans `metadata`, et qu'une réouverture retire. */
    public const TRACES_D_ARRET = ['paused_by', 'paused_at', 'ended_by', 'ended_at'];

    public function __construct(
        private readonly MaintenanceRequestService $maintenance,
        private readonly InvitationService $invitations,
        private readonly NotificationService $notifications,
    ) {}

    public function change(ServiceProviderAgencyCollaboration $collaboration, CollaborationStatus $to, User $actor): ServiceProviderAgencyCollaboration
    {
        $from = $collaboration->status;
        if ($from === $to) {
            return $collaboration;
        }

        return match ($to) {
            CollaborationStatus::Paused => $this->pause($collaboration, $actor),
            CollaborationStatus::Active => $this->resume($collaboration, $actor),
            CollaborationStatus::Ended => $this->end($collaboration, $actor),
        };
    }

    public function end(ServiceProviderAgencyCollaboration $collaboration, User $actor): ServiceProviderAgencyCollaboration
    {
        if ($collaboration->status === CollaborationStatus::Ended) {
            return $collaboration;
        }

        $provider = $collaboration->serviceProviderProfile?->user;

        DB::transaction(function () use ($collaboration, $actor, $provider): void {
            $this->verrouiller($collaboration);
            if ($collaboration->status === CollaborationStatus::Ended) {
                return;
            }

            $collaboration->forceFill([
                'status' => CollaborationStatus::Ended->value,
                'ended_at' => now()->toDateString(),
                'metadata' => array_merge($collaboration->metadata ?? [], [
                    'ended_by' => $actor->id,
                    'ended_at' => now()->toIso8601String(),
                ]),
            ])->save();

            if ($provider !== null) {
                $this->maintenance->unassignProviderFromAgency($provider, (int) $collaboration->agency_id, $actor);
            }

            $this->log($collaboration, $actor, 'sp_collaboration_ended');
            $this->prevenirLAutrePartie($collaboration, $actor, NotificationCode::ProviderCollaborationEndedByAgency);
        });

        return $collaboration->refresh();
    }

    private function pause(ServiceProviderAgencyCollaboration $collaboration, User $actor): ServiceProviderAgencyCollaboration
    {
        DB::transaction(function () use ($collaboration, $actor): void {
            // L'ordre de l'acceptation (`InvitationService::finalizeAccept`) : le profil, puis l'invitation.
            $profile = $this->verrouiller($collaboration);

            abort_code_unless(
                $collaboration->status === CollaborationStatus::Active,
                422,
                'maintenance.collaboration_transition',
            );

            $collaboration->forceFill([
                'status' => CollaborationStatus::Paused->value,
                'metadata' => array_merge($collaboration->metadata ?? [], [
                    'paused_by' => $actor->id,
                    'paused_at' => now()->toIso8601String(),
                ]),
            ])->save();

            if ($profile !== null) {
                $this->invitations->revokeOpenForInvitable($profile, $actor, (int) $collaboration->agency_id);
            }

            $this->log($collaboration, $actor, 'sp_collaboration_paused');
        });

        return $collaboration->refresh();
    }

    /** Le profil verrouillé, puis la collaboration relue : une acceptation en cours l'a peut-être déjà changée. */
    private function verrouiller(ServiceProviderAgencyCollaboration $collaboration): ?ServiceProviderProfile
    {
        $profile = ServiceProviderProfile::query()->whereKey($collaboration->service_provider_profile_id)->lockForUpdate()->first();
        $collaboration->setRawAttributes(
            ServiceProviderAgencyCollaboration::query()->whereKey($collaboration->getKey())->lockForUpdate()->firstOrFail()->getAttributes(),
            true,
        );

        return $profile;
    }

    /**
     * Reprendre n'active qu'un prestataire réel et actif : une ligne `paused` sans compte est une
     * invitation en attente, qui s'active par la fin d'onboarding et par elle seule.
     */
    private function resume(ServiceProviderAgencyCollaboration $collaboration, User $actor): ServiceProviderAgencyCollaboration
    {
        DB::transaction(function () use ($collaboration, $actor): void {
            $profile = $this->verrouiller($collaboration);

            if ($collaboration->status === CollaborationStatus::Active) {
                return;
            }

            abort_code_if(self::quitteeParLePrestataire($collaboration, $profile), 422, 'maintenance.collaboration_ended_by_provider');
            abort_code_unless(
                $profile !== null && $profile->user_id !== null && $profile->status === ServiceProviderProfileStatus::Active,
                422,
                'maintenance.collaboration_transition',
            );

            $collaboration->forceFill([
                'status' => CollaborationStatus::Active->value,
                'started_at' => $collaboration->status === CollaborationStatus::Ended
                    ? now()->toDateString()
                    : ($collaboration->started_at ?? now()->toDateString()),
                'ended_at' => null,
                'metadata' => Arr::except($collaboration->metadata ?? [], self::TRACES_D_ARRET),
            ])->save();

            $this->log($collaboration, $actor, 'sp_collaboration_resumed');
            $this->prevenirLAutrePartie($collaboration, $actor, NotificationCode::ProviderCollaborationResumed);
        });

        return $collaboration->refresh();
    }

    /** TCK-3906 (P334.03) — la fin que le prestataire a posée lui-même. Sans auteur connu, la reprise reste ouverte. */
    private static function quitteeParLePrestataire(ServiceProviderAgencyCollaboration $collaboration, ?ServiceProviderProfile $profile): bool
    {
        $auteur = data_get($collaboration->metadata, 'ended_by');

        return $collaboration->status === CollaborationStatus::Ended
            && $auteur !== null && $profile?->user_id !== null && (int) $auteur === (int) $profile->user_id;
    }

    /** TCK-3906 — la fin et la reprise s'annoncent à l'autre partie, après le commit ; jamais à l'auteur du geste. */
    private function prevenirLAutrePartie(ServiceProviderAgencyCollaboration $collaboration, User $actor, NotificationCode $auPrestataire): void
    {
        $agency = $collaboration->agency;
        $provider = $collaboration->serviceProviderProfile?->user;
        if ($agency === null || $provider === null) {
            return;
        }

        if ($provider->is($actor)) {
            $params = ['provider' => trim($provider->first_name.' '.$provider->last_name), 'agency' => $agency->name];
            $destinataires = AdminsDeLAgence::destinataires((int) $agency->id)->reject(fn (User $u): bool => $u->is($actor));
            $cible = NotificationTarget::of('service_providers')->forAgency($agency->id);
            DB::afterCommit(fn () => $destinataires->each(
                fn (User $u) => $this->notifications->send($u, NotificationCode::ProviderCollaborationEndedByProvider, $params, $cible),
            ));

            return;
        }

        DB::afterCommit(fn () => $this->notifications->send($provider, $auPrestataire, ['agency' => $agency->name]));
    }

    private function log(ServiceProviderAgencyCollaboration $collaboration, User $actor, string $event): void
    {
        activity('ServiceProviderCollaboration')
            ->performedOn($collaboration)
            ->causedBy($actor)
            ->withProperties([
                'agency_id' => $collaboration->agency_id,
                'service_provider_profile_id' => $collaboration->service_provider_profile_id,
                'status' => $collaboration->status?->value,
            ])
            ->event($event)
            ->log($event);
    }
}
