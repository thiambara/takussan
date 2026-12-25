<?php

namespace App\Listeners\Lease;

use App\Events\Lease\LeaseActivated;
use App\Models\Enums\LeaseType;
use App\Notifications\TenantWelcomeNotification;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Support\Facades\Notification;

/**
 * TCK-265 — Sends the welcome notification (in-app + email) to the
 * tenant the first time their lease becomes active. Logs the event
 * and stamps `tenant_welcomed_at` so any subsequent activation of the
 * same lease is a no-op.
 *
 * Idempotence is enforced via the `tenant_welcomed_at` column rather
 * than the existence of a previous `AppNotification` row: the column
 * is already loaded by the listener and lets us skip a query on the
 * (much larger) notifications table on every activation.
 */
class SendTenantWelcomeNotification implements ShouldQueue
{
    public function handle(LeaseActivated $event): void
    {
        $lease = $event->lease->fresh();
        if ($lease === null) {
            return;
        }

        // Idempotence guard — `LeaseActivated` may legitimately fire
        // multiple times during ops support (lease bounced through draft
        // and re-activated), but the welcome should only land once.
        if ($lease->tenant_welcomed_at !== null) {
            return;
        }

        // TCK-2368 (P238.02) — un bail renouvelé, signé plus tard, émet aussi `LeaseActivated` : le
        // locataire en place n'a pas à être accueilli une seconde fois.
        if ($lease->renewed_from_lease_id !== null) {
            return;
        }

        // TCK-3776 (P326.04, ADR-0151) — « Bienvenue chez vous », les échéances, l'espace résident : rien de cela ne vaut
        // pour un acheteur.
        if ($lease->type === LeaseType::Sale) {
            return;
        }

        $lease->loadMissing('tenant.user');
        $tenantUser = $lease->tenant?->user;

        if ($tenantUser === null) {
            // TCK-1002 (P48.02) — aucun compte rattaché : rien ne part, donc rien ne se tamponne.
            // Le tampon dit « la bienvenue est partie » ; posé ici, un compte rattaché plus tard ne
            // la recevait jamais.
            return;
        }

        // TCK-1394 (P142.06) — la marque d'abord : l'écouteur est en file, et s'il levait après
        // l'envoi (journal, `save()`), le worker le rejouait et une seconde bienvenue partait.
        // Le contrat d'idempotence est cette colonne : mieux vaut une bienvenue perdue que deux.
        $lease->forceFill(['tenant_welcomed_at' => now()])->save();

        Notification::send($tenantUser, new TenantWelcomeNotification($lease));

        activity()
            ->causedBy($tenantUser)
            ->performedOn($lease)
            ->withProperties(['lease_id' => $lease->id])
            ->event('tenant_welcomed')
            ->log('tenant_welcomed');
    }
}
