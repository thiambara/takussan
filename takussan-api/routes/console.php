<?php

use App\Jobs\Audit\PurgeExpiredActivityLogExports;
use App\Jobs\Billing\ProcessTrialExpirations;
use App\Jobs\Billing\RenewAgencySubscriptionPeriods;
use App\Jobs\Booking\CompleteEndedBookingsJob;
use App\Jobs\Booking\ExpirePendingBookingsJob;
use App\Jobs\Crm\SendProspectMatchDigest;
use App\Jobs\Documents\PurgerLesArchivesDuCoffre;
use App\Jobs\EscalateUrgentMaintenanceJob;
use App\Jobs\ExpireBookings;
use App\Jobs\Invoice\SendOverdueRemindersJob;
use App\Jobs\Lease\ApplyLateFeesJob;
use App\Jobs\Lease\ConfirmEarlyTerminationsJob;
use App\Jobs\Lease\ExpireEndedLeasesJob;
use App\Jobs\Lease\ExtendOpenEndedSchedulesJob;
use App\Jobs\Notifications\SendNotificationDigestJob;
use App\Jobs\Permissions\ProcessRoleDelegationsJob;
use App\Jobs\Privacy\PurgeExpiredDataExports;
use App\Jobs\RecordQueueHeartbeat;
use App\Jobs\RefreshDirectoryResponseTimes;
use App\Jobs\RefreshNewBuildSearchLabel;
use App\Jobs\Reporting\PurgeExpiredReportExports;
use App\Jobs\Reporting\SnapshotPlatformMetricsJob;
use App\Jobs\SendFavoriteChangeAlerts;
use App\Jobs\SendLeasePaymentReminders;
use App\Jobs\SendPropertyVisitReminders;
use App\Jobs\SendSavedSearchAlerts;
use App\Jobs\SyncPropertyCalendarFeedsJob;
use App\Models\AlertTrigger;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// TCK-737 (P05.01) — le verrou de `withoutOverlapping(N)` dure au plus la période de sa tâche. Un
// `schedule:run` tué au redéploiement ne le rend pas, et le défaut de 1 440 minutes ferait sauter
// une tâche de 5 minutes pendant 24 h. Les tâches quotidiennes gardent ce défaut, qui est leur
// période. `ScheduleOverlapLockTest` le garde pour toute tâche ajoutée.

// TCK-101 — Auto-expires pending bookings whose `created_at` is older than the
// agency-configured threshold. Distinct from `ExpireBookings` below, which
// handles the legacy `expires_at` deadline set at booking creation.
Schedule::job(new ExpirePendingBookingsJob)->everyFifteenMinutes()->withoutOverlapping(15);
Schedule::job(new ExpireBookings)->hourly()->withoutOverlapping(60);
// TCK-596 (ADR-0041 §5) — import horaire des calendriers externes des biens.
Schedule::job(new SyncPropertyCalendarFeedsJob)->hourly()->withoutOverlapping(60);
Schedule::job(new ApplyLateFeesJob)->dailyAt('02:00')->withoutOverlapping();
Schedule::job(new ProcessTrialExpirations)->dailyAt('02:15')->withoutOverlapping();
// TCK-1303 (P115.03) — la période d'un abonnement `active` échue est reconduite d'un mois (rattrapée
// jusqu'à celle qui contient maintenant). Idempotente : seules les périodes échues sont relues.
Schedule::job(new RenewAgencySubscriptionPeriods)->dailyAt('02:20')->withoutOverlapping();
// TCK-090 — Closes leases whose effective_date has passed AND whose
// penalty invoice is settled. Idempotent: unpaid penalties are skipped
// silently and reprocessed on the next sweep.
Schedule::job(new ConfirmEarlyTerminationsJob)->dailyAt('03:00')->withoutOverlapping();
// TCK-1153 (P81.02) — un bail `active` dont la fin est passée, sans renouvellement en vigueur,
// passe `expired` : sa caution se restitue. Idempotente (ne lit que des baux `active`).
Schedule::job(new ExpireEndedLeasesJob)->dailyAt('03:15')->withoutOverlapping();
// TCK-3627 (P299.03) — un bail en cours sans date de fin garde douze mois de loyers à venir. Idempotente : la suite part
// du dernier mois déjà couvert, relu sous le verrou du bail.
Schedule::job(new ExtendOpenEndedSchedulesJob)->dailyAt('03:20')->withoutOverlapping();
// TCK-1301 (P115.01) — un séjour `confirmed` dont la fin est passée passe `completed` : le séjour
// mené ne s'annule plus. TCK-2735 — un séjour seulement : candidature et offre ont pour issue le bail
// ou la vente. Idempotente (ne lit que des séjours `confirmed`).
Schedule::job(new CompleteEndedBookingsJob)->dailyAt('03:30')->withoutOverlapping();
Schedule::job(new SendLeasePaymentReminders)->dailyAt('08:00');
// TCK-599 (ADR-0050) — alertes de recherche (comptes et abonnés confirmés), par le moteur de
// `/properties`. Idempotent par la borne `last_notified_at`, RÉSERVÉE avant l'envoi et rendue
// s'il échoue (verif-599 M1).
Schedule::job(new SendSavedSearchAlerts)->dailyAt('09:00')->withoutOverlapping();
// TCK-599 — une alerte sans compte non confirmée à 48 h est effacée. Idempotent.
Schedule::command('search-alerts:purge-unconfirmed')->hourly()->withoutOverlapping(60);
// TCK-2472 (ADR-0088 §2 et §5) — le journal anonyme des recherches : empreintes de visiteur dès 47 h (HORAIRE, pour
// qu'aucune n'atteigne les 48 h que promet `privacy.ts`), lignes de plus de 13 mois. Idempotente : une suppression par
// date ; une seconde exécution ne trouve plus rien.
Schedule::command('search:purge-journal')->hourly()->withoutOverlapping(60);
// TCK-2474 (ADR-0088) — l'index des suggestions de la barre de recherche. Idempotente : elle relit tout (catalogue
// public, journal, référentiel), écrit un index temporaire neuf puis l'échange (`swapIndexes`) avec l'index servi —
// jamais d'index à moitié rempli servi ; deux exécutions simultanées échangent chacune un index complet.
Schedule::command('search:build-suggestions')->hourly()->withoutOverlapping(60);
// TCK-2476 (ADR-0088 §7) — chaque semaine, l'IA propose les variantes d'écriture (« wakam » → Ouakam) tirées des recherches
// sans résultat, en file `ai` (`RefreshSearchAliases`, unique). Idempotente : une variante est unique par (écriture, sorte,
// cible) — un second passage met à jour les mêmes preuves, ne rouvre jamais une variante rejetée ni ne touche une variante
// d'opérateur — et les mêmes saisies que le dernier passage appelé ne rappellent pas le modèle.
Schedule::command('search:refresh-aliases')->weeklyOn(1, '04:10')->timezone('Africa/Dakar')->withoutOverlapping();
// TCK-599 §5 — favoris : baisses de prix et sorties du public, une notification groupée par
// personne. Idempotent par la base de prix et `unavailable_notified_at`.
Schedule::job(new SendFavoriteChangeAlerts)->dailyAt('09:15')->withoutOverlapping();
// TCK-591 — rapprochement prospects ↔ biens arrivés ou repris en prix depuis 24 h : une
// notification par référent, jamais vide. Idempotent par jour (`data.digest_date`).
Schedule::job(new SendProspectMatchDigest)->dailyAt('08:30')->withoutOverlapping();
// TCK-092 — Per-offset overdue invoice reminders (default J+3, J+7, J+15).
// Replaces the legacy `SendOverdueInvoiceReminders` (single-shot mark-and-
// notify). Idempotent on `reminders_sent_count`; agency-scoped queries.
Schedule::job(new SendOverdueRemindersJob)->dailyAt('09:00')->withoutOverlapping();
// TCK-075 — Runs every 5 minutes to flush reminders for both the 24h and 1h
// pre-visit windows. Dedup happens through `PropertyVisit.metadata` markers
// so re-runs are idempotent even if the job overlaps with a prior tick.
Schedule::job(new SendPropertyVisitReminders)->everyFiveMinutes()->withoutOverlapping(5);
// TCK-2970 (ADR-0130 § 4) — rappel, retard, relances et « Tenu ? » des engagements, écrits au fil. Idempotente :
// chaque signal est rejugé sous verrou de ligne, marqueur compris (`due_soon_sent_at`, `overdue_signalled_at`,
// `relances`/`last_relance_at`, `check_requested_at`) ; deux passages n'écrivent qu'un événement par marqueur.
Schedule::command('commitments:signal')->everyFiveMinutes()->withoutOverlapping(5);
// TCK-103 — Hourly digest orchestrator: checks users whose local time matches
// their digest_send_at and dispatches per-user BuildUserDigestJob sub-jobs.
Schedule::job(new SendNotificationDigestJob)->hourly()->withoutOverlapping(60);
Schedule::command('media:cleanup')->dailyAt('03:00');
// TCK-2384 (ADR-0076 §8), TCK-2459 — les évaluations du socle IA, coupées la nuit par défaut : elles appellent
// de vrais modèles (1,10 $ par passage, mesuré le 2026-11-01) et se lancent à la main, depuis la console
// (`/super-admin/ai`, onglet Tableau de bord) ou par `php artisan ai:eval --all`. `AI_EVAL_NIGHTLY=true` les
// rallume. Idempotente : elle lit les jeux de cas et écrit un rapport NEUF sous `storage/ai-evals/` ; la
// référence, seul `--update-baseline` à la main la réécrit. Ses appels sont journalisés `is_evaluation` et ne
// consomment pas le budget du jour.
Schedule::command('ai:eval --all')->dailyAt('02:30')->withoutOverlapping(120)->when(fn (): bool => (bool) config('ai.eval_nightly'));
// TCK-506 (revue de PR 253) — « neuf » est figé à l'indexation : sans ceci, un
// bien de 2025 indexé en 2026 répond encore à `q=neuf` en 2028.
Schedule::job(new RefreshNewBuildSearchLabel)->dailyAt('04:00')->withoutOverlapping();
// TCK-2518 — le délai de réponse habituel des agences et des agents de l'annuaire (médiane sur 90 jours, `null` sous cinq
// conversations répondues). Idempotent : chaque passage recalcule l'état entier depuis les messages et le pose, `null`
// compris ; deux passages, même concurrents, rendent le même état.
Schedule::job(new RefreshDirectoryResponseTimes)->dailyAt('04:20')->timezone('Africa/Dakar')->withoutOverlapping();
Schedule::command('dashboard:check-alerts')->hourly()->withoutOverlapping(60); // TCK-032 P3
// TCK-083 — Hourly reminder for tasks whose `due_at` falls in the
// 23–25 h window. Idempotence is guaranteed by the marker stored in
// `tasks.metadata.reminder_24h_sent_at` (see SendTaskDueReminders).
Schedule::command('tasks:send-due-reminders')->hourly()->withoutOverlapping(60);
// TCK-080 — RGPD: send J-N reminders + execute scheduled anonymizations.
Schedule::command('account:execute-deletions')->hourly()->withoutOverlapping(60);
// TCK-225 — RGPD portability archives expire after 7 days.
Schedule::job(new PurgeExpiredDataExports)->dailyAt('02:30')->withoutOverlapping();
// TCK-1213 (P77.02) — les exports de rapport de la console expirent à J+7 : fichier supprimé,
// ligne gardée et passée `expired`. Idempotent : seules les lignes `ready` échues sont relues.
Schedule::job(new PurgeExpiredReportExports)->dailyAt('02:40')->withoutOverlapping();
// TCK-1143 (P63.04) — les exports du journal d'activité ne survivent pas à leur lien (24 h).
// Idempotent : la purge ne supprime que des fichiers échus, et rien ne les recrée.
Schedule::job(new PurgeExpiredActivityLogExports)->hourly()->withoutOverlapping(60);
// TCK-2866 (ADR-0115 § 3) — les fichiers d'export gardés pour « Retélécharger » s'effacent à leur
// échéance (`exports.retention_days`, 7 j). Idempotent : une ligne effacée n'est plus relue.
Schedule::command('exports:purge-files')->hourly()->withoutOverlapping(60);
// TCK-2905 (ADR-0117 § 3) — les vues quotidiennes d'un bien se gardent 400 jours. Idempotente : une suppression par date.
Schedule::command('properties:purge-daily-views')->dailyAt('04:20')->timezone('Africa/Dakar')->withoutOverlapping();
// TCK-2812 (ADR-0099, amendement du 2026-11-14) — les archives préparées du coffre ne survivent pas à
// leur lien (24 h) ; échouées ou perdues, elles s'effacent après 24 h. Idempotent : une ligne effacée
// n'est plus relue, et effacer un fichier absent ne fait rien.
Schedule::job(new PurgerLesArchivesDuCoffre)->hourly()->withoutOverlapping(60);
// TCK-601 (ADR-0044 §5) — KYC d'agence : relances J-30 / J-7 puis expiration le jour venu.
Schedule::command('kyc:expire-dossiers')->dailyAt('06:00')->withoutOverlapping();
// TCK-2783 — rappel d'expiration d'une pièce du coffre à J-60 et J-7 (jour de Dakar). Idempotent :
// les jalons envoyés sont mémorisés sur la pièce avec la date visée.
Schedule::command('documents:remind-expiring')->dailyAt('07:00')->timezone('Africa/Dakar')->withoutOverlapping();
// TCK-096 — Escalate urgent maintenance requests to agency managers
Schedule::job(new EscalateUrgentMaintenanceJob)->hourly()->withoutOverlapping(60);

// TCK-108 — Process role delegation activation and expiration
Schedule::job(new ProcessRoleDelegationsJob)->everyFiveMinutes()->withoutOverlapping(5);

// TCK-249 — Invitation lifecycle sweepers (hourly, both idempotent).
//  - `invitations:expire` flips `sent → expired` once `expires_at` is past
//    and notifies the inviter.
//  - `invitations:remind` emails a J+2 reminder to invitees who haven't
//    accepted yet, using `last_reminded_at` for dedup.
// TCK-592 (P10) — clôture contradictoire : `completed` depuis 7 jours sans confirmation ni
// contestation du demandeur → `closed`, acteur nul. Idempotente.
Schedule::command('maintenance:auto-close')->dailyAt('04:00')->withoutOverlapping();
Schedule::command('invitations:expire')->hourly()->withoutOverlapping(60);
Schedule::command('invitations:remind')->hourly()->withoutOverlapping(60);

// TCK-589 — les jetons expirés (durée absolue ou `expires_at`) sont purgés chaque jour ;
// 24 h de grâce pour qu'un jeton tout juste échu reste lisible dans la liste des sessions.
Schedule::command('sanctum:prune-expired --hours=24')->daily()->withoutOverlapping();
// TCK-589 (vérification adverse m7) — et les jetons morts d'INACTIVITÉ, que la purge de
// Sanctum ne voit pas : même règle que `AccessTokenGate`, même grâce de 24 h.
Schedule::command('sessions:prune-idle --hours=24')->daily()->withoutOverlapping();
// TCK-1015 (P57.03) — les jetons de réinitialisation ne quittaient la table qu'à l'usage : une
// demande abandonnée y gardait son adresse pour toujours. Le jeu `activations` (7 jours,
// TCK-781) partage la table avec `users` (60 min) : purger par `users` effacerait au bout d'une
// heure le lien d'activation d'un gérant provisionné. Idempotente (un `DELETE` par date).
Schedule::command('auth:clear-resets activations')->daily()->withoutOverlapping();
// TCK-600 (ADR-0055) — une session d'impersonation échue se ferme, et sa cible en est prévenue.
Schedule::command('impersonation:close-expired')->everyMinute()->withoutOverlapping(1);

// TCK-600 (S15) — la santé : un battement par file (exécuté seulement si un worker la consomme),
// puis l'instantané des sondes, que la route publique `/api/health` lit en cache.
foreach (RecordQueueHeartbeat::QUEUES as $file) {
    Schedule::job(new RecordQueueHeartbeat($file), $file)->everyMinute();
}
Schedule::command('health:probe')->everyMinute()->withoutOverlapping(1);
// TCK-600 (S16) — alertes d'exploitation, écrites à leur transition seulement.
Schedule::command('alerts:evaluate')->everyFiveMinutes()->withoutOverlapping(5);
// TCK-3071 — la liste des tâches planifiées que la console lit (la requête HTTP ne voit pas ce fichier). Idempotente :
// elle réécrit la même liste.
Schedule::command('scheduler:snapshot')->everyTenMinutes()->withoutOverlapping(10);

// TCK-250 — Garbage-collect resumable wizard drafts older than 90 days.
Schedule::command('wizard-drafts:purge')->dailyAt('03:30')->withoutOverlapping();

// TCK-266 — Hourly J+7 reminder for tenants whose move-in inventory is
// still unsigned. Idempotent via `tenant_onboarding_checklists.reminders_sent`.
Schedule::command('tenant-onboarding:remind')->hourly()->withoutOverlapping(60);

// TCK-294 — Pull Mtarget delivery reports instead of receiving them on an
// unauthenticatable webhook (ardoise D-49).
//
// Idempotence. Mtarget's pulling read is DESTRUCTIVE — a successful call
// empties the queue it returns — so a re-run never re-reads the same
// reports, and safety cannot come from the read side. It comes from the
// write side: a report only ever UPDATEs the delivery attempt matched on
// `(provider, provider_message_id)`, never inserts one; writing the same
// status twice is a no-op; and a status precedence blocks any regression
// (a report drained out of order cannot walk `delivered` backwards). The
// command is therefore safe to replay at any moment, and a failed call
// stops the drain instead of consuming reports our side cannot store.
//
// Cadence — every five minutes, arbitrated rather than guessed:
//  · nothing user-facing waits on a DLR (they feed reporting and the
//    delivery status of a notification), so sub-minute freshness buys
//    nothing;
//  · Mtarget keeps reports for one month, so the cadence carries no risk
//    of loss — only of latency;
//  · the operator's own advice is to poll while results come back and to
//    space out the calls when the queue is empty, which is exactly the
//    shape here: one tick drains up to `max_per_call × max_batches`
//    reports in a loop, then waits five minutes;
//  · the floor cost is 288 calls a day per account when nothing is
//    pending — negligible against any plausible quota.
// `withoutOverlapping()` keeps two drains off the same queue; the run is
// a no-op while `sms.dlr_pulling.enabled` is false (its default).
Schedule::command('sms:pull-mtarget-dlr')->everyFiveMinutes()->withoutOverlapping(5);

// TCK-594 (AC20) — rappel des reversements programmés échus. Idempotent par
// `payouts.metadata.due_reminded_at`, posé avant l'envoi : une exécution rejouée ne renvoie rien.
// Elle ne décaisse rien (décaissement manuel, ADR-0039 §1).
Schedule::command('payouts:remind-due')->dailyAt('07:30')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-594 (ADR-0039 §3) — le 1er du mois, avis du relevé de gérance du mois précédent.
// TCK-3629 — puis rattrapage de l'avant-dernier mois. Idempotente par bailleur et par mois (marque de cache, instantané).
Schedule::command('payouts:send-owner-statements')->monthlyOn(1, '08:00')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-3031 (ADR-0141 § 3) — l'instantané de l'indice des prix demandés du mois précédent, le 1er du mois ; rejoué le 2 et
// le 3, au cas où le passage du 1er aurait manqué (TCK-3220). Idempotente :
// un mois qui a déjà une case n'est ni recalculé ni réécrit (`IndiceDesPrix::figer()`, sous
// verrou consultatif de transaction) ; IndexNow n'est notifié que sur une écriture réelle d'une case publiée.
Schedule::command('market-index:snapshot')->cron('30 2 1-3 * *')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-595 (ADR-0057 §3) — l'instantané quotidien des métriques plateforme, pour la veille : ses flux
// et les stocks mesurés à l'exécution. Rejoué, il réécrit la même ligne (`upsert` sur `date`). La
// tendance à 30 jours de la console se lit dans ces lignes, et nulle part ailleurs.
Schedule::job(new SnapshotPlatformMetricsJob)->dailyAt('00:30')->withoutOverlapping();

// TCK-602 (ADR-0051 §6) — rétention du journal des webhooks par canal (`config/webhooks.php`).
// Idempotente : une suppression par date, qu'une seconde exécution trouve vide. La lecture de la
// console ne purge plus rien.
Schedule::command('webhooks:prune')->dailyAt('03:45')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-691 (P19.02) — rétention des tentatives d'envoi SMS et WhatsApp : 90 jours, puis le numéro
// du destinataire (`to`) disparaît avec la ligne. Idempotente : une suppression par date.
Schedule::command('notifications:prune-delivery-attempts')->dailyAt('03:50')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-803 (P19.07, ADR-0044 amendement B) — un job échoué se conserve 30 jours, `payload` compris
// (il porte le job sérialisé, donc ses données) : il se rejoue dans ce délai, ou ne se rejoue plus.
// `queue:prune-batches` garde la durée par défaut du framework. Idempotentes : une suppression par date.
Schedule::command('queue:prune-failed --hours=720')->dailyAt('03:55')->timezone('Africa/Dakar')->withoutOverlapping();
Schedule::command('queue:prune-batches')->dailyAt('03:57')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-918 (P19.06) — une notification in-app lue se conserve 6 mois après sa lecture, puis
// disparaît avec ses tentatives d'envoi. Idempotente : une suppression par date.
Schedule::command('notifications:prune-read')->dailyAt('04:05')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-2391 (ADR-0077 §9) — la purge du Radar : annonces jamais publiées à 90 jours ou dès un STOP, réponses non confirmées,
// preuves échues (3 ans après le retrait du dernier bien), numéro d'un annonceur sans annonce restante. Idempotente : chaque
// étape ne choisit que ce qui est encore dû, relu sous verrou. Le job `PurgeRadarAdvertiser` la rejoue aussitôt après un STOP.
Schedule::command('radar:purge')->dailyAt('04:15')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-2974 (ADR-0131 § 6) — les propositions du copilote du fil (`fil.*`) vidées à 30 jours, la ligne gardée.
// Idempotente : un UPDATE qui ne choisit que les lignes encore pleines et assez anciennes.
Schedule::command('messaging:purge-copilot-proposals')->dailyAt('04:25')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-2431 (ADR-0077 §9, ADR-0083) — le compteur anonyme du jour des annonceurs par nature, AVANT la purge de 04:15 (qui remet
// la nature à `unknown`) : le jour, la nature, deux nombres. Idempotent (`insertOrIgnore` sur jour et nature) ; la purge le
// pose elle-même en premier si ce passage a manqué.
Schedule::command('radar:count-natures')->dailyAt('04:13')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-2393 (ADR-0083 §3) — les annonces collectées disparues de leur site, d'après le dernier passage qui a lu toute la liste ;
// une disparition rattachée à un bien publié écrit `radar_source_listing_gone` (alertable). Idempotente : chaque disparition
// se réclame une fois. Sans passage de collecte, elle ne trouve rien.
Schedule::command('radar:observe-sources')->everyFifteenMinutes()->withoutOverlapping(15);

// TCK-2342 (P19.04, ADR-0044 amendement du 2026-10-25) — le journal d'activité par famille : 12 mois
// par défaut, 5 ans pour les journaux de preuve, 10 ans pour les pièces comptables
// (`PruneActivityLog`). Idempotente : une suppression par date, par lots.
Schedule::command('audit:prune-activity-log')->dailyAt('04:10')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-537 (AC3) — les deux durées de la politique de confidentialité (§ 6) que rien ne tenait : les
// pièces KYC, 5 ans après la fin du profil (ou de l'agence) qui les porte (`PruneEndedKycPieces`) ;
// les demandes de contact sans compte, 3 ans après leur dernier échange (`PruneContactLeads`). Et
// la preuve du consentement, 5 ans après l'effacement du compte (`PruneConsentProofs`).
// Idempotentes : une suppression par date, qu'une seconde exécution trouve vide.
Schedule::command('kyc:prune-ended-pieces')->dailyAt('04:15')->timezone('Africa/Dakar')->withoutOverlapping();
Schedule::command('crm:prune-contact-leads')->dailyAt('04:20')->timezone('Africa/Dakar')->withoutOverlapping();
Schedule::command('account:prune-consent-proofs')->dailyAt('04:25')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-633 lot F (ADR-0061 §9) — fin des boosts échus, réconciliation (filet des écritures de masse),
// expiration et préavis des lots de crédits. Idempotent : chaque transition est réclamée par un
// `UPDATE … WHERE status IN (…)`, un lot expiré est soldé à zéro, un préavis est marqué.
Schedule::command('boosts:tick')->everyFiveMinutes()->withoutOverlapping(5);

// TCK-2392 (ADR-0077 §10) — la collecte automatique du Radar : passages perdus clos, passages dus mis en file (file longue,
// `CrawlRadarSource`), fusion des doublons entre sites. Rien ne part tant qu'aucune source n'est allumée par le porteur.
// Idempotente : un seul passage actif par site (index unique partiel), une fusion jugée une fois (`merge_checked_at`).
Schedule::command('radar:crawl')->everyFifteenMinutes()->withoutOverlapping(15);

// TCK-2423 (ADR-0076, amendement du 2026-10-31) — le prochain lot d'annonces sans vecteur à jour, en file `ai`. Sans clé ni table,
// rien ne part. Idempotente : une annonce à jour (empreinte du texte) n'est jamais reprise, et un échec suspend les balayages.
Schedule::command('radar:embed-listings')->everyFifteenMinutes()->withoutOverlapping(15);

// TCK-2470 (ADR-0087 §6) — la nuit, un passage des cibles de la demande sans résultat, en file `ai` (`RefreshRadarDemandTargets`).
// Éteint ou sans opérateur, rien ne part. Idempotente : des signaux de même empreinte que la dernière révision n'appellent pas le
// modèle (seul `demand_count` est recompté, sans IA, au même résultat) ; le job est unique et deux passages se sérialisent sur la
// ligne du réglage ; une cible déjà créée en double est refusée par l'empreinte de ses critères.
Schedule::command('radar:refresh-demand-targets')->dailyAt('03:40')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-2519 — le slug au nom des fiches `/agents/{slug}` : pose celui d'une fiche devenue publique depuis le dernier passage
// (jusque-là résolue par `username`, puis redirigée en 301), et recalcule celui d'un compte qui a changé de rôle. Idempotente :
// un slug déjà juste n'est pas réécrit (`PublicSlugService::appliquer`), et une collision est tranchée par suffixe sur la ligne.
Schedule::command('users:public-slugs')->hourlyAt(25)->withoutOverlapping(60);

// TCK-2980 (ADR-0132 § 4, « Rétention ») — le numéro des relais du pont s'efface 90 jours après leur dernier envoi ; la ligne
// reste. Idempotente : un numéro déjà effacé n'est plus visé.
Schedule::command('pont:effacer-numeros')->dailyAt('03:55')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-2985 (ADR-0132 § 6) — le résumé du lundi du bailleur, 09:00 heure de Dakar : un par (bailleur, agence), à qui l'a activé.
// Idempotente par semaine ISO (`owner_weekly_digests`, unique) : relancée la même semaine, elle n'envoie rien de plus.
Schedule::command('owners:weekly-digest')->weeklyOn(1, '09:00')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-3025 (ADR-0141 § 6) — les mesures de Core Web Vitals des visiteurs se gardent 90 jours. Idempotente : une
// suppression par date, par lots, qu'une seconde exécution trouve vide.
Schedule::command('web-vitals:prune')->dailyAt('04:35')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-3034 (ADR-0142 § 7) — le journal des alertes se garde 180 jours (`AlertTrigger::prunable()`, envois compris par
// la clé étrangère). Idempotente : une suppression par date, qu'une seconde exécution trouve vide.
Schedule::command('model:prune', ['--model' => [AlertTrigger::class]])->dailyAt('04:40')->timezone('Africa/Dakar')->withoutOverlapping();

// TCK-3081 (audit 09, décision 6a) — une demande de droits ouverte à 3 jours de son échéance écrit UNE fois
// `privacy_request_due_soon` (alertable). Idempotente : une demande déjà signalée (activité existante pour ce sujet et
// cet événement) n'est jamais resignalée, quel que soit le nombre de passages.
Schedule::command('privacy:flag-due-soon')->dailyAt('08:00')->timezone('Africa/Dakar')->withoutOverlapping();
