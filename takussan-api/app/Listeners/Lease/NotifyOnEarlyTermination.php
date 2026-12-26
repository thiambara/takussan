<?php

namespace App\Listeners\Lease;

use App\Events\Lease\LeaseEarlyTerminationCancelled;
use App\Events\Lease\LeaseEarlyTerminationConfirmed;
use App\Events\Lease\LeaseEarlyTerminationRequested;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\User;
use App\Notifications\LeaseEarlyTerminationNotification;
use App\Services\Lease\PartieDeLaRupture;
use App\Services\Membership\AdminsDeLAgence;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Support\Facades\Notification;

/**
 * TCK-090 — Notifies the tenant, the landlord and (TCK-3747) the agency of
 * every transition: requested → cancelled / confirmed. The notification class
 * delegates channel selection to `PreferenceResolver`.
 */
class NotifyOnEarlyTermination implements ShouldQueue
{
    public function handleRequested(LeaseEarlyTerminationRequested $event): void
    {
        // P345.02 — la console prévient elle-même le locataire, compte ou non ; personne d'autre n'est joignable.
        if (PartieDeLaRupture::de($event->lease, $event->actor) === PartieDeLaRupture::PLATEFORME) {
            return;
        }

        $this->dispatch($event->lease, LeaseEarlyTerminationNotification::TRANSITION_REQUESTED, $event->actor, $event->invoice);
    }

    public function handleCancelled(LeaseEarlyTerminationCancelled $event): void
    {
        $this->dispatch($event->lease, LeaseEarlyTerminationNotification::TRANSITION_CANCELLED, $event->actor);
    }

    public function handleConfirmed(LeaseEarlyTerminationConfirmed $event): void
    {
        // `?? null` : un événement mis en file avant TCK-3747 ne porte pas d'auteur.
        $this->dispatch($event->lease, LeaseEarlyTerminationNotification::TRANSITION_CONFIRMED, $event->actor ?? null);
    }

    protected function dispatch(Lease $lease, string $transition, ?User $actor, ?Invoice $invoice = null): void
    {
        $lease->loadMissing(['tenant.user', 'landlord']);

        $tenantUser = $lease->tenant?->user;
        $landlord = $lease->landlord;

        // TCK-3747 (P321.04) — l'agent du bail, à défaut les administrateurs actifs de son agence, sauf l'auteur du
        // geste. Les parties, elles, gardent l'avis de leur propre geste.
        $agency = AdminsDeLAgence::membreSinonDestinataires($lease->agent, $lease->agency_id)
            ->reject(fn (User $user): bool => $actor !== null && $user->is($actor));

        $recipients = collect([$tenantUser, $landlord])
            ->filter()
            ->concat($agency)
            ->unique('id')
            ->values();

        if ($recipients->isEmpty()) {
            return;
        }

        Notification::send(
            $recipients,
            new LeaseEarlyTerminationNotification($lease, $transition, $invoice, PartieDeLaRupture::de($lease, $actor)),
        );
    }
}
