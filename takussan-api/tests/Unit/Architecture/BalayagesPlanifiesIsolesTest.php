<?php

namespace Tests\Unit\Architecture;

use App\Console\Commands\Payouts\RemindDuePayouts;
use App\Jobs\Billing\RenewAgencySubscriptionPeriods;
use App\Jobs\Lease\ApplyLateFeesJob;
use App\Services\Admin\ScheduledRunRecorder;
use App\Support\Jobs\EchecsIsoles;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\Artisan;
use ReflectionClass;
use ReflectionMethod;
use Tests\TestCase;

/**
 * P282.03 (TCK-3492) — une tâche planifiée qui parcourt des éléments passe par {@see EchecsIsoles} : sans lui, un seul
 * élément en échec bloque tous les suivants, à chaque passage.
 *
 * La garde lit la classe de chaque tâche de `routes/console.php`, et les méthodes de service que cette classe appelle
 * elle-même. Elle ne descend pas plus bas : la boucle d'un service appelé par un service ne se voit pas ici. Une méthode
 * qui boucle doit tenir `$echecs`, pour isoler ses éléments ou pour le passer à qui les isole.
 */
class BalayagesPlanifiesIsolesTest extends TestCase
{
    /**
     * Les boucles hors du parcours, par motif, sans le préfixe `App\\`. La liste ne fait que rétrécir : une boucle isolée
     * en sort, et {@see self::PLAFOND} baisse avec elle.
     */
    private const EXCEPTIONS = [
        'isole déjà chaque élément, par son propre `try` : à ramener au parcours commun quand un ticket y passe' => [
            'Console\Commands\AiEval::handle',
            'Console\Commands\ExecuteScheduledAccountDeletions::handle',
            'Console\Commands\Payouts\SendOwnerStatements::handle',
            'Jobs\SendFavoriteChangeAlerts::handle',
            'Jobs\SendLeasePaymentReminders::claim',
            'Jobs\SendLeasePaymentReminders::handle',
            'Jobs\SendSavedSearchAlerts::handle',
            'Jobs\SyncPropertyCalendarFeedsJob::handle',
            'Services\Booking\BookingExpirationService::expirePendingBookings',
            'Services\Invitation\InvitationService::remindPending',
        ],
        'pas un balayage : une lecture, un affichage, une écriture d\'un seul tenant, ou le détail d\'un seul élément' => [
            'Console\Commands\PruneWebhookLogs::handle',
            'Console\Commands\RemindTenantOnboarding::alreadyReminded',
            'Console\Commands\SignalCommitments::handle',
            'Jobs\Booking\ExpirePendingBookingsJob::handle',
            'Jobs\Crm\SendProspectMatchDigest::recipientFor',
            'Jobs\RefreshDirectoryResponseTimes::handle',
            'Jobs\SendFavoriteChangeAlerts::deplacer',
            'Jobs\SendFavoriteChangeAlerts::traiter',
            'Jobs\SendLeasePaymentReminders::detail',
            'Jobs\SendPropertyVisitReminders::notifyFor',
            'Services\Admin\ScheduledTaskInspector::capturer',
            'Services\Ai\Evaluation\EvaluationRunner::run',
            'Services\Ai\Evaluation\EvaluationRunner::verdict',
            'Services\Booking\PropertyCalendarSyncService::sync',
            'Services\Directory\ResponseTimes::parAgence',
            'Services\Directory\ResponseTimes::parAgent',
            'Services\Invoice\OverdueReminderService::agenciesWithRemindableInvoices',
            'Services\Market\IndiceDesPrix::figer',
            'Services\Membership\MembershipCapabilityResolver::isStaffAt',
            'Services\Notifications\Sms\Dlr\DlrReportApplier::apply',
            'Services\Payments\PaymentGatewayService::availableProviders',
            'Services\Payout\PayoutApprovers::holders',
            'Services\Public\PublicProfileFacts::rolesPublics',
            'Services\Radar\Observatory\RadarNatureCounter::record',
            'Services\Search\Suggestions\SuggestionIndexBuilder::build',
        ],
        'P282.07 et P282.08 : à isoler par leur ticket' => [
            'Console\Commands\Payouts\RemindDuePayouts::handle',
            'Jobs\EscalateUrgentMaintenanceJob::handle',
            'Jobs\Invoice\SendOverdueRemindersJob::handle',
            'Jobs\Permissions\ProcessRoleDelegationsJob::handle',
            'Services\Invoice\OverdueReminderService::sendForAgency',
            'Services\Owners\ResumeDuLundi::envoyer',
        ],
        'défaut connu : un élément qui lève arrête les suivants ; hors du périmètre de P282.03' => [
            'Console\Commands\AutoCloseMaintenanceRequests::handle',
            'Console\Commands\CheckThresholdAlertsCommand::handle',
            'Console\Commands\FlagPrivacyRequestsDueSoon::handle',
            'Console\Commands\MediaCleanup::handle',
            'Console\Commands\PruneEndedKycPieces::handle',
            'Console\Commands\PurgeExpiredExportFiles::handle',
            'Console\Commands\SmsPullMtargetDlr::handle',
            'Console\Commands\UsersPublicSlugs::handle',
            'Jobs\Audit\PurgeExpiredActivityLogExports::handle',
            'Jobs\Crm\SendProspectMatchDigest::handle',
            'Jobs\Documents\PurgerLesArchivesDuCoffre::handle',
            'Jobs\Notifications\SendNotificationDigestJob::handle',
            'Jobs\Privacy\PurgeExpiredDataExports::handle',
            'Jobs\Reporting\PurgeExpiredReportExports::handle',
            'Jobs\SendSavedSearchAlerts::compterLesResultats',
            'Services\Admin\ImpersonationService::closeExpired',
            'Services\Boost\BoostLifecycle::endExpired',
            'Services\Boost\BoostLifecycle::reconcileAll',
            'Services\Boost\BoostStatsRecorder::flush',
            'Services\Boost\SpotlightPurchaseService::releaseForInactiveAgencies',
            'Services\Credits\CreditExpiryNotifier::sendNotices',
            'Services\Credits\CreditLedger::expireDue',
            'Services\Invitation\InvitationService::expire',
            'Services\Radar\Crawl\RadarCrawlScheduler::enqueueDue',
            'Services\Radar\Observatory\RadarAvailabilityCheck::proposeWithdrawals',
            'Services\Radar\Observatory\RadarSourceWatch::observe',
            'Services\Radar\RadarAutoMerge::sweep',
        ],
    ];

    /** Le nombre d'exceptions. Il baisse, il ne monte pas. */
    private const PLAFOND = 68;

    public function test_toute_boucle_de_tache_planifiee_passe_par_le_parcours_commun(): void
    {
        $exceptions = array_map(fn (string $m): string => 'App\\'.$m, array_merge(...array_values(self::EXCEPTIONS)));
        $boucles = $this->bouclesSansParcours();

        $this->assertSame([], array_values(array_diff($boucles, $exceptions)), 'Boucle de tâche planifiée hors du parcours : passer chaque élément par EchecsIsoles::isoler().');
        $this->assertSame([], array_values(array_diff($exceptions, $boucles)), 'Exception qui ne sert plus : la retirer, et baisser PLAFOND.');
        $this->assertCount(self::PLAFOND, $exceptions);
    }

    /** La garde voit les boucles qu'elle juge : une tâche isolée et le service qu'elle appelle sont bien lus. */
    public function test_la_garde_lit_la_tache_et_le_service_qu_elle_appelle(): void
    {
        $taches = $this->tachesPlanifiees();
        $this->assertContains(ApplyLateFeesJob::class, $taches);
        $this->assertContains(RemindDuePayouts::class, $taches, 'une commande planifiée');
        $this->assertContains('App\Services\Billing\AgencySubscriptionService::renewPeriods', array_map(
            fn (ReflectionMethod $m): string => $m->class.'::'.$m->name,
            $this->methodesLues(RenewAgencySubscriptionPeriods::class),
        ));
    }

    /** @return list<string> */
    private function bouclesSansParcours(): array
    {
        $trouvees = [];
        foreach ($this->tachesPlanifiees() as $tache) {
            foreach ($this->methodesLues($tache) as $methode) {
                $corps = self::code($methode);
                if (preg_match('/\bforeach\s*\(|->(?:chunk\w*|each\w*|lazy\w*|cursor)\(/', $corps) === 1 && ! str_contains($corps, '$echecs')) {
                    $trouvees[] = $methode->class.'::'.$methode->name;
                }
            }
        }
        $trouvees = array_values(array_unique($trouvees));
        sort($trouvees);

        return $trouvees;
    }

    /** @return list<class-string> */
    private function tachesPlanifiees(): array
    {
        $commandes = array_map(fn (object $c): string => $c::class, Artisan::all());
        $classes = array_map(function (object $evenement) use ($commandes): string {
            $nom = ScheduledRunRecorder::nomDe($evenement);

            return $commandes[$nom] ?? $commandes[strtok($nom, ' ')] ?? $nom;
        }, app(Schedule::class)->events());

        return array_values(array_unique(array_filter($classes, fn (string $c): bool => str_starts_with($c, 'App\\'))));
    }

    /** @return list<ReflectionMethod> les méthodes de la tâche, et celles des services importés qu'elle appelle par leur nom */
    private function methodesLues(string $tache): array
    {
        $classe = new ReflectionClass($tache);
        $methodes = array_filter($classe->getMethods(), fn (ReflectionMethod $m): bool => $m->getFileName() === $classe->getFileName());

        preg_match_all('/^use (App\\\\Services\\\\[\w\\\\]+);/m', (string) file_get_contents($classe->getFileName()), $imports);
        preg_match_all('/(?:->|::)(\w+)\(/', self::code($classe), $appels);
        foreach ($imports[1] as $service) {
            foreach (array_unique($appels[1]) as $nom) {
                if (method_exists($service, $nom) && (new ReflectionMethod($service, $nom))->class === $service) {
                    $methodes[] = new ReflectionMethod($service, $nom);
                }
            }
        }

        return array_values($methodes);
    }

    private static function code(ReflectionClass|ReflectionMethod $element): string
    {
        $lignes = file($element->getFileName());
        $php = '<?php '.implode('', array_slice($lignes, $element->getStartLine() - 1, $element->getEndLine() - $element->getStartLine() + 1));

        return implode('', array_map(
            fn (array|string $jeton): string => is_string($jeton) ? $jeton : (in_array($jeton[0], [T_COMMENT, T_DOC_COMMENT], true) ? '' : $jeton[1]),
            token_get_all($php),
        ));
    }
}
