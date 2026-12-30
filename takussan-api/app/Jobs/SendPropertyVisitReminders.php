<?php

namespace App\Jobs;

use App\Domain\Notifications\NotificationCode;
use App\Domain\Notifications\NotificationTarget;
use App\Jobs\Concerns\AlertsOnFirstFailure;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\VisitStatus;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Agency\PresenceDansLAgence;
use App\Services\Lead\ContactLeadService;
use App\Services\Model\NotificationService;
use App\Services\Notifications\ContactSansCompte;
use App\Services\Visit\VisitNotifier;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;
use Illuminate\Support\Facades\DB;

/**
 * TCK-075 — Scheduled every 5 minutes (see `routes/console.php`).
 *
 * Dispatches two reminder waves per visit:
 *
 *   - **24 h window**: visits whose `scheduled_at` falls in (now+21h, now+24h05m).
 *   - **1 h window**: visits whose `scheduled_at` falls in (now+15m, now+65m).
 *
 * TCK-3652 (P282.09) — the lower bound is how long a missed run can be caught up: 3 h after the 24 h reminder was
 * due, and until 15 minutes before the visit for the 1 h one. A visit confirmed (or moved) less than 24 h ahead
 * missed nothing: it only gets the 1 h reminder.
 *
 * Only `confirmed` visits are targeted — requested/scheduled visits
 * haven't been acknowledged yet. Each reminder is marked on the visit's
 * `metadata` JSON so re-runs never double-send. TCK-1527 (P169.01) — the marks are cleared by
 * {@see PropertyVisit} whenever `scheduled_at` changes: a moved visit is reminded for its new slot.
 *
 * TCK-588 (ADR-0032) — le rappel est le code `visit.reminder`, rendu dans la langue de chaque
 * destinataire, et il atteint enfin le visiteur SANS COMPTE : `visitor`, sinon le compte du
 * client lié, sinon son téléphone (`visitor_phone`, puis `customer.phone`) — WhatsApp s'il y a
 * consenti, sinon SMS. Plus l'agent, comme avant — s'il compte encore (TCK-1314).
 *
 * TCK-3346 (P282.04) — chaque fenêtre et chaque visite est jouée à part : un rappel qui lève est
 * rapporté, sa marque n'est pas posée, les autres partent au même passage, et la tâche finit en échec.
 *
 * TCK-3603 (P295.07 ; ADR-0048, amendement du 2026-12-25) — l'agence du bien est suspendue : aucun rappel, et sa marque
 * reste libre, pour qu'il parte si la suspension est levée à temps. À la place, un seul avis au visiteur par créneau.
 * TCK-3732 (P318.04) — de même d'une agence fermée qui n'a plus ni personnel ni bailleur, avec son propre texte.
 */
class SendPropertyVisitReminders implements ShouldQueue
{
    use AlertsOnFirstFailure, Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    /** Le passage tombe toutes les cinq minutes : un rappel peut partir ces minutes-là avant son heure. */
    private const AVANCE = 5;

    /** @var list<array{window:string,meta_key:string,minutes:int,rattrapage:int}> `minutes` avant la visite, rattrapé `rattrapage` minutes */
    private const WINDOWS = [
        ['window' => '24h', 'meta_key' => PropertyVisit::REMINDER_MARKERS[0], 'minutes' => 60 * 24, 'rattrapage' => 60 * 3],
        ['window' => '1h', 'meta_key' => PropertyVisit::REMINDER_MARKERS[1], 'minutes' => 60, 'rattrapage' => 45],
    ];

    private NotificationService $notifications;

    public function handle(): void
    {
        $this->notifications = app(NotificationService::class);

        $echecs = new EchecsIsoles;

        foreach (self::WINDOWS as $config) {
            $echecs->isoler(
                ['visit_reminder_window' => $config['window']],
                fn () => $this->sendWindow($config['window'], $config['meta_key'], $config['minutes'], $config['rattrapage'], $echecs),
            );
        }

        $echecs->relancerLePremier();
    }

    private function sendWindow(string $window, string $metaKey, int $minutes, int $rattrapage, EchecsIsoles $echecs): void
    {
        $target = now()->addMinutes($minutes);
        $from = $target->copy()->subMinutes($rattrapage);
        $to = $target->copy()->addMinutes(self::AVANCE);

        PropertyVisit::query()
            ->where('status', VisitStatus::Confirmed)
            // TCK-2502 — une visite à tranche n'a pas d'heure fixée : aucun rappel « 24 h » ni
            // « 1 h avant » ne part pour un début de tranche. Confirmer fixe l'heure et lève la tranche.
            ->whereNull('preferred_window')
            ->whereBetween('scheduled_at', [$from, $to])
            ->with(['property.agency', 'visitor', 'agent', 'customer.user'])
            ->chunkById(100, function ($visits) use ($window, $metaKey, $echecs) {
                foreach ($visits as $visit) {
                    $echecs->isoler(
                        ['property_visit_id' => $visit->id],
                        fn () => $this->notifyFor($visit, $window, $metaKey),
                    );
                }
            });
    }

    private function notifyFor(PropertyVisit $visit, string $window, string $metaKey): void
    {
        // Claim + send atomically: take a row lock on the visit, re-read
        // metadata inside the transaction, and only dispatch if the
        // marker is still empty. Without this, two concurrent scheduler
        // ticks could both pass the "not sent yet" check and both emit
        // the same reminder. Transaction + lockForUpdate is portable SQL and
        // avoids driver-specific JSON_SET/jsonb_set shenanigans.
        //
        // ⚠ This said "(works on SQLite/MySQL/Postgres)"; only PostgreSQL is
        // left (ADR-0020). One PostgreSQL caveat that list hid: `FOR UPDATE`
        // is REFUSED on an aggregate — `->lockForUpdate()->count()` raises
        // `SQLSTATE[0A000]`. This call locks a ROW, which is the supported
        // and correct shape.
        DB::transaction(function () use ($visit, $window, $metaKey) {
            $fresh = PropertyVisit::query()
                ->whereKey($visit->id)
                ->lockForUpdate()
                ->first();

            if (! $fresh || ($window === '24h' && $fresh->creneauFixeLe()?->gt($fresh->scheduled_at->copy()->subDay()))) {
                return;
            }

            $agence = $fresh->property?->agency;
            $code = match (true) {
                $agence?->status === AgencyStatus::Suspended => NotificationCode::VisitAgencySuspended,
                PresenceDansLAgence::fermeeSansPersonne($agence) => NotificationCode::VisitAgencyClosed,
                default => NotificationCode::VisitReminder,
            };
            $nonAssuree = $code !== NotificationCode::VisitReminder;
            $marque = $nonAssuree ? PropertyVisit::AGENCY_SUSPENDED_MARKER : $metaKey;

            $metadata = $fresh->metadata ?? [];
            if (! empty($metadata[$marque])) {
                return;
            }

            // Reload the relations we need on the locked row; the
            // eager-loaded copy passed in above is outside the lock.
            $fresh->loadMissing(['property.agency', 'visitor', 'agent', 'customer.user']);

            $visitor = $fresh->visitor ?? $fresh->customer?->user;
            $contact = $visitor === null ? ContactSansCompte::fromVisit($fresh) : null;
            $recipients = array_values(array_filter([
                $visitor ?? ($contact?->hasPhone() ? $contact : null),
                // TCK-1493 (P107.01) — un compte sans téléphone vérifié : le canal mobile part au
                // numéro de la visite ou de la fiche, sous la borne des SMS de visite.
                $visitor !== null ? ContactSansCompte::relaisMobileDuCompte($visitor, ContactSansCompte::fromVisit($fresh)) : null,
            ]));
            foreach ($nonAssuree ? [] : $this->agencySide($fresh) as $member) {
                if ($member->id !== $visitor?->id) {
                    $recipients[] = $member;
                }
            }

            if ($recipients === []) {
                return;
            }

            $params = [
                'property' => $fresh->property?->title ?? '#'.$fresh->id,
                'scheduled_at' => $fresh->scheduled_at?->toIso8601String(),
            ] + ($nonAssuree ? [] : ['window' => $window]);
            foreach ($recipients as $recipient) {
                // TCK-590 (passe 4, X2) — vers un contact sans compte, le SMS du rappel passe par
                // la borne des SMS de visite, seule source du plafond.
                if ($recipient instanceof ContactSansCompte) {
                    app(VisitNotifier::class)->reminderToContact($fresh, $recipient, $params, $code);

                    continue;
                }
                $this->notifications->send(
                    $recipient,
                    $code,
                    $params,
                    $recipient instanceof User ? NotificationTarget::of('visit', $fresh->id) : null,
                    // P203.01 (TCK-2161) — l'intégration de l'agence du bien.
                    agencyId: $fresh->property?->agency_id !== null ? (int) $fresh->property->agency_id : null,
                );
            }

            $metadata[$marque] = now()->toIso8601String();
            $fresh->forceFill(['metadata' => $metadata])->save();
        });
    }

    /**
     * TCK-1314 (P126.02, porteur 2026-10-22) — la part « agence » du rappel : l'agent assigné s'il
     * peut encore recevoir un avis de la visite, par le prédicat de
     * {@see VisitNotifier::agencyRecipients()} ; s'il était assigné et ne compte plus (suspendu,
     * retiré de l'agence, bloqué), les admins actifs de l'agence du bien. Une visite non attribuée
     * ne rappelle personne côté agence, comme avant.
     *
     * @return list<User>
     */
    private function agencySide(PropertyVisit $visit): array
    {
        if ($visit->agent === null) {
            return [];
        }

        if (app(VisitNotifier::class)->agentUtilisable($visit)) {
            return [$visit->agent];
        }

        return app(ContactLeadService::class)->agencyAdmins($visit->property?->agency_id)->all();
    }
}
