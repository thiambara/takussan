<?php

namespace App\Providers;

use App\Contracts\Payments\DisbursementDriverContract;
use App\Http\Middleware\ThrottleRequestsByNetwork;
use App\Listeners\Admin\DispatchAlerts;
use App\Mail\Transport\BoundedResendClient;
use App\Models\AccountDeletionRequest;
use App\Models\Activity as AuditActivity;
use App\Models\Address;
use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\AgencyUpgradeRequest;
use App\Models\Booking;
use App\Models\BookingPayment;
use App\Models\Commitment;
use App\Models\Conversation;
use App\Models\Customer;
use App\Models\DataExport;
use App\Models\Document;
use App\Models\Enums\Capability;
use App\Models\Favorite;
use App\Models\Guarantor;
use App\Models\Inventory;
use App\Models\Invitation;
use App\Models\Invoice;
use App\Models\KpiConfig;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MaintenanceRequest;
use App\Models\Message;
use App\Models\Payout;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\PlatformProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\PropertyContactLead;
use App\Models\PropertyVisit;
use App\Models\RadarListing;
use App\Models\Review;
use App\Models\RoleDelegation;
use App\Models\Task;
use App\Models\ThresholdAlert;
use App\Models\User;
use App\Notifications\Channels\AppDatabaseChannel;
use App\Notifications\Channels\SmsChannel;
use App\Notifications\Channels\WhatsappChannel;
use App\Observers\AgencyObserver;
use App\Observers\AnnuleLesEngagementsDeSonObjet;
use App\Observers\DocumentsDuPorteurObserver;
use App\Observers\FavoriteObserver;
use App\Observers\FermeLeFilDeSonObjet;
use App\Observers\InventoryOnboardingObserver;
use App\Observers\LeaseObserver;
use App\Observers\LeasePaymentOnboardingObserver;
use App\Observers\MaintenanceRequestObserver;
use App\Observers\MessageObserver;
use App\Observers\PaymentPlatformFeeObserver;
use App\Observers\PlatformProfileObserver;
use App\Observers\Privacy\PrivacyRegistryObserver;
use App\Observers\PropertyObserver;
use App\Observers\PropertyPublicCacheObserver;
use App\Observers\PropertyVisitObserver;
use App\Observers\RadarListingTargetObserver;
use App\Observers\ReviewObserver;
use App\Observers\RevoqueLesLiensDeSesDocuments;
use App\Observers\SallesDeLaFicheClient;
use App\Observers\UserObserver;
use App\Policies\ActivityLogPolicy;
use App\Policies\AgencyIndicatorPolicy;
use App\Policies\AgencyPolicy;
use App\Policies\AgencyRolePolicy;
use App\Policies\AgencyUpgradeRequestPolicy;
use App\Policies\AgentProfilePolicy;
use App\Policies\BookingPaymentPolicy;
use App\Policies\BookingPolicy;
use App\Policies\CommitmentPolicy;
use App\Policies\ConversationPolicy;
use App\Policies\CustomerPolicy;
use App\Policies\DocumentPolicy;
use App\Policies\GuarantorPolicy;
use App\Policies\InventoryPolicy;
use App\Policies\InvitationPolicy;
use App\Policies\InvoicePolicy;
use App\Policies\LeasePaymentPolicy;
use App\Policies\LeasePolicy;
use App\Policies\MaintenanceRequestPolicy;
use App\Policies\MediaPolicy;
use App\Policies\OwnerProfilePolicy;
use App\Policies\OwnerStatementPolicy;
use App\Policies\PayoutPolicy;
use App\Policies\Profiles\ServiceProviderProfilePolicy;
use App\Policies\PropertyContactLeadPolicy;
use App\Policies\PropertyModerationPolicy;
use App\Policies\PropertyPolicy;
use App\Policies\PropertyVisitPolicy;
use App\Policies\ReviewPolicy;
use App\Policies\RoleDelegationPolicy;
use App\Policies\TaskPolicy;
use App\Rules\MotDePasseSansOctetNul;
use App\Services\Admin\ScheduledRunRecorder;
use App\Services\Auth\AccessTokenGate;
use App\Services\Auth\OtpPreview;
use App\Services\Auth\Voice\VoiceCodeDrivers;
use App\Services\Auth\Voice\VoiceCodeSender;
use App\Services\Crm\CustomerDuplicateDetector;
use App\Services\Formatting\CurrencyFormatter;
use App\Services\Governance\GovernanceAlertService;
use App\Services\Media\PhotoConversionFormat;
use App\Services\Membership\MembershipCapabilityResolver;
use App\Services\Messaging\SujetsDuFil;
use App\Services\Notifications\Sms\Dlr\LogDlrPuller;
use App\Services\Notifications\Sms\Dlr\MtargetDlrPuller;
use App\Services\Notifications\Sms\Dlr\SmsDlrPullerInterface;
use App\Services\Notifications\Sms\Drivers\LAfricaMobileSmsDriver;
use App\Services\Notifications\Sms\Drivers\LogSmsDriver;
use App\Services\Notifications\Sms\Drivers\MtargetSmsDriver;
use App\Services\Notifications\Sms\Drivers\OrangeSmsDriver;
use App\Services\Notifications\Sms\IntegrationLocator;
use App\Services\Notifications\Sms\OperatorResolver;
use App\Services\Notifications\Sms\OrangeDailyCapTracker;
use App\Services\Notifications\Sms\OrangeOAuthTokenCache;
use App\Services\Notifications\Sms\PhoneNumber;
use App\Services\Notifications\Sms\QuietHoursGuard;
use App\Services\Notifications\Sms\SmsDriverInterface;
use App\Services\Notifications\Sms\SmsRouterDriver;
use App\Services\Notifications\Whatsapp\CloudApiWhatsappDriver;
use App\Services\Notifications\Whatsapp\LogWhatsappDriver;
use App\Services\Notifications\Whatsapp\ServiceWindow;
use App\Services\Notifications\Whatsapp\WhatsappDriverInterface;
use App\Services\Payout\Disbursement\ManualDisbursementDriver;
use App\Services\Pdf\DomPdfPageTotalDriver;
use App\Services\Radar\ClaimLinks;
use App\Services\Radar\DnsHostResolver;
use App\Services\Radar\HostResolver;
use App\Services\Radar\RadarAutoMerge;
use App\Services\Radar\RadarMatcher;
use App\Services\Radar\Similarity\RadarTextSimilarity;
use App\Services\Radar\Similarity\TrigramTextSimilarity;
use App\Services\Radar\Whatsapp\RadarCloudWhatsappDriver;
use App\Services\Radar\Whatsapp\RadarLogWhatsappDriver;
use App\Services\Radar\Whatsapp\RadarWhatsappDriver;
use App\Services\Reporting\PlatformReportingService;
use App\Services\Review\ReviewModerationScope;
use App\Services\Search\Query\DatabasePlaceLexicon;
use App\Services\Search\Query\DatabaseVocabularyAliases;
use App\Services\Search\Query\PlaceLexicon;
use App\Services\Search\Query\VocabularyAliases;
use App\Services\Search\Suggestions\SearchSuggestions;
use App\Services\Webhooks\WebhookJournal;
use App\Support\ImpersonationContext;
use App\Support\LienFront;
use App\Support\Logging\SanitizingFailedJobProvider;
use App\Support\ProductionOrigin;
use App\Support\TelephoneSaisi;
use App\Support\VisitorFingerprint;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Auth\Notifications\VerifyEmail;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Contracts\Events\Dispatcher;
use Illuminate\Http\Exceptions\ThrottleRequestsException;
use Illuminate\Http\Request;
use Illuminate\Mail\Transport\ResendTransport;
use Illuminate\Notifications\ChannelManager;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Blade;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;
use Illuminate\Validation\Rules\Password;
use Laravel\Sanctum\PersonalAccessToken;
use LemonSqueezy\Laravel\LemonSqueezy;
use SocialiteProviders\Manager\SocialiteWasCalled;
use Spatie\Activitylog\Models\Activity;
use Spatie\MediaLibrary\MediaCollections\Models\Media;

class AppServiceProvider extends ServiceProvider
{
    /** Vérification adverse M1 (c) — codes SMS vérifiables par numéro et par 15 min. */
    public const PHONE_VERIFY_PER_WINDOW = 4;

    public const PHONE_VERIFY_WINDOW_MINUTES = 15;

    /** Vérification adverse m1 — bornes des invitations (un SMS sous l'expéditeur Takussan). */
    public const INVITATIONS_PER_INVITER_PER_HOUR = 20;

    public const INVITATIONS_PER_NUMBER_PER_DAY = 3;

    public const INVITATION_RESEND_MINUTES = 10;

    public function register(): void
    {
        $this->registerCurrencyFormatter();
        // TCK-851 (P37.01) — un débit numérique (`throttle:N,M`) compte le /64 d'une IPv6. Liaison
        // dans le conteneur, et non alias : `withoutMiddleware(ThrottleRequests::class)` des tests
        // remplace cette même entrée, et continue d'éteindre le débit.
        $this->app->bind(ThrottleRequests::class, ThrottleRequestsByNetwork::class);
        $this->registerSmsServices();
        $this->registerWhatsappServices();
        // TCK-2940 (ADR-0126 § 2) — le pilote d'appel, relu de la configuration à chaque résolution.
        $this->app->bind(VoiceCodeSender::class, fn ($app) => VoiceCodeDrivers::make($app));

        // TCK-383 — SINGLETON, et c'est la condition de la déduplication : le conteneur résout un
        // écouteur à chaque dispatch, et une même exécution en échec en déclenche deux.
        $this->app->singleton(ScheduledRunRecorder::class);

        // TCK-600 (ADR-0055 §5) — la session d'impersonation de la requête courante.
        $this->app->scoped(ImpersonationContext::class);

        // TCK-1235 (P109.02) — le pilote dompdf du paquet laisse `counter(pages)` à 0 : celui du
        // dépôt écrit le total de pages. Les autres pilotes de `spatie/laravel-pdf` ne changent pas.
        $this->app->singleton('laravel-pdf.driver.dompdf', fn () => new DomPdfPageTotalDriver(config('laravel-pdf.dompdf', [])));

        // TCK-2386 (ADR-0077 §10) — la résolution DNS du Radar, injectée : `UrlFetcher` contrôle
        // toutes les adresses d'un nom avant de s'y connecter, et les tests la doublent.
        $this->app->bind(HostResolver::class, DnsHostResolver::class);

        // TCK-2473 (ADR-0088) — les lieux que l'analyse de la saisie reconnaît : le référentiel géographique, en cache.
        $this->app->bind(PlaceLexicon::class, DatabasePlaceLexicon::class);
        // TCK-2476 (ADR-0088 §7) — les variantes d'écriture actives d'un type ou d'un terme, que l'analyse lit en vocabulaire.
        $this->app->bind(VocabularyAliases::class, DatabaseVocabularyAliases::class);

        // TCK-2392 — le quatrième signal de rapprochement du Radar : un pilote par `radar.similarity.driver`, `trigram` à défaut.
        $this->app->bind(RadarTextSimilarity::class, fn ($app) => $app->make(
            config('radar.similarity.drivers.'.config('radar.similarity.driver')) ?? TrigramTextSimilarity::class,
        ));

        // TCK-2423 (ADR-0076, amendement du 2026-10-31) — une fusion automatique ne voit jamais un signal vectoriel.
        $this->app->when(RadarAutoMerge::class)->needs(RadarMatcher::class)->give(
            fn ($app) => $app->make(RadarMatcher::class, ['similarity' => $app->make(TrigramTextSimilarity::class)]),
        );

        // TCK-594 (ADR-0039 §1) — décaisser, distinct d'encaisser. Un seul pilote : le manuel tracé.
        $this->app->bind(DisbursementDriverContract::class, ManualDisbursementDriver::class);

        // TCK-601 (ADR-0044 §2) — `failed_jobs.exception` reçoit la forme sûre de l'exception,
        // jamais son message ni sa trace d'arguments.
        $this->app->extend('queue.failer', fn ($failer) => new SanitizingFailedJobProvider($failer));
        // TCK-597 (verif-597 passe 2 n2) — SCOPED, pour que la policy et le contrôleur partagent la
        // mémoire par requête des prédicats de l'acteur ; remise à zéro entre deux jobs de la file.
        $this->app->scoped(ReviewModerationScope::class);

        // TCK-620 (ADR-0060) — SCOPED : le code SMS émis par la requête courante, que le middleware
        // `ExposeOtpPreview` rend hors production.
        $this->app->scoped(OtpPreview::class);

        // TCK-602 (ADR-0051 §4) — SCOPED : le journal du webhook en cours, que le middleware
        // `webhook.journal` ouvre et que le gestionnaire annote, dans la même requête.
        $this->app->scoped(WebhookJournal::class);

        // TCK-602 — la route du paquet Lemon Squeezy est reprise à l'URL et au nom identiques
        // (`routes/lemon-squeezy.php`), derrière un débit et le journal : le paquet n'en avait aucun.
        LemonSqueezy::ignoreRoutes();
    }

    public function boot(Dispatcher $events): void
    {
        // P71.02 — l'aperçu des codes SMS ne démarre jamais sur l'API de production.
        OtpPreview::refuserSurLaProduction();
        // P106.03 (TCK-1358) — ni sous un autre `APP_ENV` que `production`.
        ProductionOrigin::refuserUnAutreAppEnv();
        $this->loadRoutesFrom(base_path('routes/lemon-squeezy.php'));
        $this->bootUrlRoot();
        $this->bootRequestMacros();
        $this->bootRateLimiters();
        // TCK-3655 (P301.07) — un slug à octet nul ne désigne rien : 404 du routeur. PDO coupe à cet octet et trouvait
        // la fiche de ce qui le précède ; la recherche d'un ancien slug, elle, rendait 500.
        Route::pattern('slug', '[^/\x00]+');
        // TCK-624 — la règle du mot de passe est CELLE du front (`passwordSchema`) : 8 à 72
        // caractères, une lettre, un chiffre. L'API n'exigeait que `min:8` : un client qui
        // contournait le formulaire posait « aaaaaaaa ». Inscription, réinitialisation et
        // acceptation d'invitation passent toutes par `Password::defaults()`.
        Password::defaults(fn () => Password::min(8)->max(72)->letters()->numbers()->rules([new MotDePasseSansOctetNul]));
        // TCK-589 — le rappel UNIQUE de Sanctum (statut du compte + bornes de session).
        // Un second `authenticateAccessTokensUsing` écraserait celui-ci : TCK-600 ajoute
        // sa clause DANS `AccessTokenGate`, pas ici.
        AccessTokenGate::register();
        $this->bootObservers();
        $this->bootReportingHooks();
        $this->bootGatesAndPolicies();
        $this->bootBladeDirectives();
        $this->bootSocialiteProviders($events);
        // TCK-443 — les écouteurs de `app/Listeners` ne sont PAS enregistrés ici, et
        // c'est une correction, pas un oubli. `Application::configure()` appelle
        // `withEvents()` lui-même (Laravel 13,
        // `Illuminate/Foundation/Application.php:250`) : tout `app/Listeners` est DÉJÀ
        // auto-découvert, alors que `bootstrap/app.php` n'écrit `withEvents()` nulle
        // part. ⚠ Ne pas conclure de `bootstrap/app.php` que la découverte est éteinte
        // — le fichier de configuration ne dit pas l'état de l'application.
        //
        // La règle du framework est le glob `handle*` plus `__invoke`, premier
        // paramètre typé classe (`Foundation/Events/DiscoverEvents.php:87-90`) : la
        // forme tableau `[Classe::class, 'handleOrderCreated']` n'y échappe donc PAS,
        // contrairement à ce qu'on a cru trois fois de suite.
        //
        // Chaque `Event::listen()` qui vivait ici en posait un SECOND — les deux
        // inscriptions apparaissant sous des chaînes différentes (`App\Listeners\X` et
        // `App\Listeners\X@handle`), rien ne les dédoublonnait. Mesuré sur
        // l'application bootée : 20 couples (écouteur, méthode, événement) enregistrés
        // deux fois, dont deux courriels de vérification par inscription.
        //
        // Le cas `Registered` → `SendEmailVerificationNotification` venait d'un SECOND
        // mécanisme : cet écouteur vit hors de `app/Listeners`, la découverte ne le voit
        // pas, et c'est `EventServiceProvider::configureEmailVerification()` qui le
        // ré-enregistre en `booted()` tant que `$listen[Registered::class]` est absent.
        //
        // ⚠ Ne PAS « corriger » en coupant la découverte : `DispatchAlerts` n'a aucun
        // enregistrement explicite et ne vit que par elle.
        // `tests/Feature/Events/EventListenerDuplicationTest.php` garde les deux sens.
        $this->bootAuthEventListeners();
        $this->bootNotificationChannels();
        $this->bootMailTransports();
    }

    // -----------------------------------------------------------------
    // register() helpers
    // -----------------------------------------------------------------

    private function registerCurrencyFormatter(): void
    {
        // TCK-084 — share a single CurrencyFormatter so both the Blade
        // directive and any controller/service can resolve the same instance.
        $this->app->singleton(CurrencyFormatter::class);
    }

    private function registerSmsServices(): void
    {
        // TCK-102 — register the multi-provider SMS stack. Each leaf
        // driver is shared (scoped) so its in-process state (Mtarget batch
        // counter, LAM ret_url cache, etc.) survives across notifications
        // dispatched in the same request. The router collects them by id.
        // TCK-765 (P11.06) — the locator caches Integration rows (null
        // included), so it and every class holding it are `scoped()`: the
        // queue worker forgets them between two jobs, and an Integration
        // turned on or rotated takes effect on the next job instead of
        // after the worker's --max-time.
        $this->app->scoped(IntegrationLocator::class);
        $this->app->singleton(OperatorResolver::class);
        $this->app->singleton(QuietHoursGuard::class);
        $this->app->singleton(OrangeDailyCapTracker::class);
        $this->app->singleton(OrangeOAuthTokenCache::class);
        $this->app->singleton(LogSmsDriver::class);
        $this->app->scoped(OrangeSmsDriver::class);
        $this->app->scoped(MtargetSmsDriver::class);
        $this->app->scoped(LAfricaMobileSmsDriver::class);
        $this->app->scoped(SmsRouterDriver::class, function ($app): SmsRouterDriver {
            return new SmsRouterDriver(
                drivers: [
                    'orange' => $app->make(OrangeSmsDriver::class),
                    'mtarget' => $app->make(MtargetSmsDriver::class),
                    'lafricamobile' => $app->make(LAfricaMobileSmsDriver::class),
                    'log' => $app->make(LogSmsDriver::class),
                ],
                operators: $app->make(OperatorResolver::class),
                quietHours: $app->make(QuietHoursGuard::class),
                orangeCap: $app->make(OrangeDailyCapTracker::class),
                integrations: $app->make(IntegrationLocator::class),
                config: $app->make('config'),
            );
        });

        // The interface resolves to whatever driver is active in this
        // env: in `local`/`testing` we default to log-only, otherwise the
        // router orchestrates the real providers.
        $this->app->bind(SmsDriverInterface::class, function ($app): SmsDriverInterface {
            $default = (string) $app['config']->get('sms.default_driver', 'router');

            return match ($default) {
                'log' => $app->make(LogSmsDriver::class),
                default => $app->make(SmsRouterDriver::class),
            };
        });

        // TCK-294 — Inbound DLR, pulled rather than pushed. Same
        // driver/registry shape as the send side: one interface, N
        // drivers, one conditional binding on config. `log` is the
        // default so nothing calls the operator until an env says so.
        $this->app->singleton(LogDlrPuller::class);
        $this->app->scoped(MtargetDlrPuller::class);
        $this->app->bind(SmsDlrPullerInterface::class, function ($app): SmsDlrPullerInterface {
            return match ((string) $app['config']->get('sms.dlr_pulling.driver', 'log')) {
                'mtarget' => $app->make(MtargetDlrPuller::class),
                default => $app->make(LogDlrPuller::class),
            };
        });
    }

    private function registerWhatsappServices(): void
    {
        // TCK-282 — WhatsApp Cloud (Meta) outbound stack. Mono-provider, so
        // there is no router: the channel talks to the bound driver directly
        // and falls back to the SMS router on ineligibility / hard failure.
        $this->app->singleton(ServiceWindow::class);
        $this->app->singleton(LogWhatsappDriver::class);
        $this->app->scoped(CloudApiWhatsappDriver::class);

        // `log` in local/testing, `cloud` everywhere else.
        $this->app->bind(WhatsappDriverInterface::class, function ($app): WhatsappDriverInterface {
            $default = (string) $app['config']->get('whatsapp.default_driver', 'cloud');

            return match ($default) {
                'log' => $app->make(LogWhatsappDriver::class),
                default => $app->make(CloudApiWhatsappDriver::class),
            };
        });

        // TCK-2395 (ADR-0077 §5) — le numéro du Radar, distinct de celui des notifications : un pilote à lui, qui ne lit que
        // `config/radar_whatsapp.php`. `log` par défaut : rien ne part tant que le porteur n'a pas posé `cloud`.
        $this->app->bind(RadarWhatsappDriver::class, function ($app): RadarWhatsappDriver {
            return match ((string) $app['config']->get('radar_whatsapp.driver', 'log')) {
                'cloud' => $app->make(RadarCloudWhatsappDriver::class),
                default => $app->make(RadarLogWhatsappDriver::class),
            };
        });
    }

    // -----------------------------------------------------------------
    // boot() helpers
    // -----------------------------------------------------------------

    /**
     * TCK-1058 (P73.01) — l'origine des URL que l'API rend (`url()`, `route()`, routes signées) est
     * celle d'`APP_URL`, jamais celle de la requête. Le serveur Next joint l'API par son adresse
     * interne (ADR-0052 § 5), et `X-Forwarded-Host` n'est plus cru (TCK-853) : sans cette racine,
     * ces URL partaient au navigateur avec l'hôte interne, signature comprise. Aucun en-tête ne
     * choisit donc l'hôte, et toute URL dépend de la justesse d'`APP_URL` dans chaque environnement.
     * `RacineDesUrlTest` le garde.
     */
    private function bootUrlRoot(): void
    {
        $racine = rtrim((string) config('app.url'), '/');
        $schema = parse_url($racine, PHP_URL_SCHEME);

        if ($racine === '' || ! is_string($schema)) {
            return;
        }

        URL::forceRootUrl($racine);
        URL::forceScheme($schema);
    }

    private function bootRequestMacros(): void
    {
        // TCK-141 — `$request->activeProfile()` reads the profile resolved by
        // `ResolveActiveProfile`. Returns null on routes the middleware did
        // not run on (public/auth-less endpoints).
        Request::macro('activeProfile', function () {
            /** @var Request $this */
            return $this->attributes->get('active_profile');
        });
    }

    private function bootRateLimiters(): void
    {
        // TCK-107 — PAR VISITEUR. TCK-652 : sans `->by()`, la clé est la même pour tout le site
        // (`ThrottleRequests` ne compte que `md5(nom.$limit->key)`) — un visiteur qui tapait vite
        // faisait répondre 429 à tous les autres. 60/min jusqu'au 2026-11-04 : la suggestion à chaque
        // frappe (TCK-2475) coupait un visiteur à sa deuxième saisie (revue adverse n° 6).
        RateLimiter::for('search-suggest', fn (Request $request) => Limit::perMinute(SearchSuggestions::RATE_PER_MINUTE)->by($this->visitorRateLimitKey($request)));

        // Public POST endpoints — keyed by authenticated user_id when a valid
        // Bearer token is present, otherwise by the visitor IP (resolved via
        // TrustProxies + X-Forwarded-For). Authenticated users behind a shared
        // NAT can no longer DoS each other, and a logged-in user keeps the
        // same bucket across networks. `$request->user('sanctum')` is invoked
        // *before* ResolveActiveProfile runs at the end of the api group, so
        // we probe the sanctum guard directly here — Sanctum caches the
        // resolved user on the guard, so the downstream middleware call is a
        // hit, not a second DB query.
        RateLimiter::for('public-report', fn (Request $request) => Limit::perHour(5)->by($this->visitorRateLimitKey($request)));
        RateLimiter::for('public-visit-request', fn (Request $request) => Limit::perHour(10)->by($this->visitorRateLimitKey($request)));
        RateLimiter::for('public-contact-lead', fn (Request $request) => Limit::perMinutes(10, 5)->by($this->visitorRateLimitKey($request)));
        // TCK-599 (ADR-0050 §4) — l'alerte sans compte, par VISITEUR. La borne par CONTACT vit
        // dans `PublicSearchAlertController::store()` (verif-599 m2) : posée ici, ses en-têtes
        // `X-RateLimit-*` sortaient — `ThrottleRequests` garde le plus petit « remaining » de
        // toutes les limites, et un tiers lisait qu'une autre personne avait visé ce contact.
        RateLimiter::for('public-search-alert', fn (Request $request) => Limit::perMinutes(10, 10)->by('visitor:'.$this->visitorRateLimitKey($request)));
        // TCK-590 — un clic WhatsApp / Appeler compté. Plus large que le contact (un visiteur
        // hésite et reclique), assez étroit pour qu'un script ne gonfle pas les compteurs.
        RateLimiter::for('public-contact-click', fn (Request $request) => Limit::perMinutes(10, 20)->by($this->visitorRateLimitKey($request)));
        // TCK-590 (vérification adverse, B2) — `POST /property-visits` : une visite planifiée naît
        // confirmée et fait partir un SMS. Deux bornes : par ÉMETTEUR (le compte, la route est
        // authentifiée) et par DESTINATAIRE (le numéro saisi, ramené à E.164, ou la fiche client) —
        // une agence légitime ne prévient pas dix fois le même client dans l'heure.
        //
        // Passe 2 (n1) — le destinataire est le NUMÉRO normalisé, d'où qu'il vienne : saisi, ou lu
        // sur la fiche choisie (la priorité de `planForCustomer`). La clé `fiche:<id>` seule se
        // contournait en alternant le numéro et des fiches portant ce même numéro.
        RateLimiter::for('visit-planning', function (Request $request) {
            $limites = [Limit::perHour(30)->by('emetteur:'.($request->user()?->id ?? $this->clientNetwork($request)))];

            $telephone = TelephoneSaisi::normaliser($request->input('visitor_phone'));
            if ((! is_string($telephone) || $telephone === '') && is_numeric($request->input('customer_id'))) {
                $telephone = TelephoneSaisi::normaliser(
                    Customer::query()->whereKey((int) $request->input('customer_id'))->value('phone'),
                );
            }
            $destinataire = is_string($telephone) && $telephone !== ''
                ? 'tel:'.$telephone
                : (is_numeric($request->input('customer_id')) ? 'fiche:'.(int) $request->input('customer_id') : null);
            if ($destinataire !== null) {
                $limites[] = Limit::perHour(5)->by('destinataire:'.$destinataire);
            }

            return $limites;
        });

        // Public read surface (catalogue browse / search / show). There is no
        // global `throttle:api` on the api group, so these otherwise-unbounded
        // endpoints (full-catalogue scraping, heavy search) need an explicit
        // limiter. Keyed by visitor (authenticated user_id, else IP) so a
        // logged-in browser keeps a stable bucket and shared-NAT visitors are
        // not collapsed once authenticated.
        RateLimiter::for('public-read', fn (Request $request) => Limit::perMinute(90)->by($this->visitorRateLimitKey($request)));
        // TCK-598 — `POST /public/properties/{slug}/view`. Le service de comptage déduplique déjà
        // par (bien, IP) ; ce limiteur borne le nombre d'appels, pas le compte.
        RateLimiter::for('public-view', fn (Request $request) => Limit::perMinute(30)->by($this->visitorRateLimitKey($request)));
        // TCK-2569 — `POST /public/properties/sponsored-impressions`, la déclaration groupée des emplacements affichés.
        // Le compteur déduplique par (visiteur, bien) sur 30 min ; ce limiteur borne les appels, pas le compte.
        RateLimiter::for('public-sponsored-impressions', fn (Request $request) => Limit::perMinute(30)->by($this->visitorRateLimitKey($request)));
        // TCK-3025 (ADR-0141 § 6) — `POST /public/web-vitals` : au plus cinq balises par page vue (LCP, INP, CLS, FCP,
        // TTFB). Hors du groupe `public-read` (90/min), qu'elles videraient ; borné par visiteur, en cache seulement.
        RateLimiter::for('public-web-vitals', fn (Request $request) => Limit::perMinute(60)->by('web-vitals:'.$this->visitorRateLimitKey($request)));
        // TCK-3019 (ADR-0088 § 8) — `POST /public/properties/search-journal` : une déclaration par recherche affichée. Le
        // journal compte un visiteur par IP, jour et recherche ; ce limiteur borne les appels, pas le compte.
        RateLimiter::for('public-search-journal', fn (Request $request) => Limit::perMinute(30)->by('search-journal:'.$this->visitorRateLimitKey($request)));
        // TCK-2599 (ADR-0093) — `POST /public/geo/resolve-link` : un lien collé SANS compte déclenche
        // une requête SORTANTE. Par IP (réseau /64 en IPv6), et plus serré que la route connectée
        // (20/min par compte) ; préfixe propre, pour ne partager aucun compteur avec elle.
        RateLimiter::for('public-geo-link', fn (Request $request) => Limit::perMinute(10)->by('geo-link-ip:'.$this->clientNetwork($request)));

        // TCK-2609 (ADR-0094 §3) — l'aperçu d'une invitation par son jeton, sans compte : par IP, assez
        // large pour un invité qui recharge, assez serré pour qu'on n'y énumère pas de jetons. La
        // demande d'un nouveau lien écrit à l'invitant : 5 par heure.
        RateLimiter::for('public-invitation-preview', fn (Request $request) => Limit::perMinute(30)->by('invitation-preview-ip:'.$this->clientNetwork($request)));
        RateLimiter::for('public-invitation-renewal', fn (Request $request) => Limit::perHour(5)->by('invitation-renewal-ip:'.$this->clientNetwork($request)));

        // TCK-596 (ADR-0042 §2) — l'envoi d'un code de signature de bail : par utilisateur, 3/min et
        // 10/h, EN PLUS de la borne du canal SMS (5/h) et du délai de renvoi de 60 s du service.
        RateLimiter::for('lease-signature-code', function (Request $request) {
            $key = 'user:'.($request->user()?->id ?? $this->clientNetwork($request));

            // Deux clés distinctes : deux limites de même clé partageraient un seul compteur.
            return [Limit::perMinute(3)->by('min:'.$key), Limit::perHour(10)->by('hour:'.$key)];
        });
        // La saisie du code : le verrou à 5 essais faux est dans le service ; ceci borne les requêtes.
        RateLimiter::for('lease-signature', fn (Request $request) => Limit::perMinute(10)->by('user:'.($request->user()?->id ?? $this->clientNetwork($request))));

        // TCK-596 (ADR-0041 §4) — le flux iCal d'un bien, lu par les plateformes tierces
        // (quelques appels par heure et par flux).
        RateLimiter::for('ical-export', fn (Request $request) => $this->feedLimits($request));
        // VERIF-596 m4 (ADR-0041 §5) — l'enregistrement d'un flux importé déclenche une résolution DNS
        // et un appel sortant : par utilisateur, 10 par heure, quel que soit le bien.
        RateLimiter::for('calendar-feed-create', fn (Request $request) => Limit::perHour(10)->by('user:'.($request->user()?->id ?? $this->clientNetwork($request))));

        // TCK-591 (ADR-0034) — le flux iCalendar est public (le secret est dans l'URL) : une
        // application d'agenda l'interroge toutes les quelques heures, un essai de jetons beaucoup
        // plus souvent.
        RateLimiter::for('calendar-feed', fn (Request $request) => $this->feedLimits($request));

        // P36.07 (TCK-798) — accusés de livraison SMS et WhatsApp : un seau par fournisseur et par
        // IP. Ils arrivent en rafale depuis quelques IP (jusqu'à 500 par envoi Mtarget, un statut
        // par message chez Meta) : l'ancien `throttle:120,1` en refusait le surplus. Le débit
        // freine le forçage du jeton d'URL. Un refus se journalise ici, puisque le journal des
        // webhooks vient après le débit et n'en garde aucune ligne ; la réponse reste celle de
        // `ThrottleRequestsException`, que l'enveloppe globale rend en 429.
        // TCK-2980 — `webhook-messagerie` : le webhook générique de la messagerie (ADR-0132 § 0).
        foreach (['webhook-sms-orange', 'webhook-sms-mtarget', 'webhook-sms-lafricamobile', 'webhook-whatsapp', 'webhook-whatsapp-radar', 'webhook-messagerie'] as $limiter) {
            RateLimiter::for($limiter, fn (Request $request) => Limit::perMinute(600)
                ->by('ip:'.$this->clientNetwork($request))
                ->response(function (Request $request, array $headers) use ($limiter): never {
                    Log::warning('[webhook] débit dépassé, accusé refusé en 429', [
                        'limiter' => $limiter,
                        'ip' => $request->ip(),
                        'route' => $request->route()?->getName(),
                    ]);

                    throw new ThrottleRequestsException('Too Many Attempts.', null, $headers);
                }));
        }

        // TCK-606 (ADR-0046, amendement du 2026-11-16, point 4) — webhooks de paiement : un seau par
        // INTÉGRATION (empreinte du jeton de l'URL, jamais le jeton en clair), pour que deux agences
        // derrière une même IP de fournisseur n'épuisent pas le seau l'une de l'autre ; et une borne
        // par IP, plus large, qui freine l'essai de jetons (chaque jeton inventé aurait sinon son
        // seau neuf). L'ancienne URL (410) a le sien, qui ne touche jamais ceux des URL à jeton.
        RateLimiter::for('payment-webhook', fn (Request $request) => [
            Limit::perMinute(60)->by('payment-webhook-integration:'.hash('sha256', (string) $request->route('token'))),
            Limit::perMinute(600)->by('payment-webhook-ip:'.$this->clientNetwork($request)),
        ]);
        RateLimiter::for('payment-webhook-gone', fn (Request $request) => Limit::perMinute(60)
            ->by('payment-webhook-gone-ip:'.$this->clientNetwork($request)));

        // TCK-2982 (ADR-0132 § 5) — le lien d'action, public : borné par IP ET par jeton (empreinte, jamais
        // le clair), comme le lien de paiement.
        RateLimiter::for('action-link', fn (Request $request) => [
            Limit::perMinute(30)->by('action_link_ip:'.$this->clientNetwork($request)),
            Limit::perMinute(20)->by('action_link:'.hash('sha256', (string) $request->route('token'))),
        ]);
        // /TCK-2982

        // TCK-606 (verif-602 m4) — le lien de paiement : `verify` déclenche un appel sortant chez le
        // fournisseur avec la clé de l'agence, `initiate` ouvre un checkout. Bornés par IP ET par
        // JETON (empreinte `sha256`, jamais en clair) : un lien qui fuit ne se martèle plus depuis N IP.
        RateLimiter::for('pay-link-verify', fn (Request $request) => [
            Limit::perMinute(6)->by('pay_link_verify_ip:'.$this->clientNetwork($request)),
            Limit::perMinute(6)->by('pay_link:verify:'.hash('sha256', (string) $request->route('token'))),
        ]);
        // TCK-3180 (P264.05) — la même vérification, connectée : le même appel sortant. L'écran de retour interroge
        // 4 fois par minute ; la seconde borne tient un compte qui passerait d'un paiement à l'autre.
        RateLimiter::for('payment-verify', fn (Request $request) => [
            Limit::perMinute(12)->by("payment-verify:{$request->user()?->id}:{$request->route('paymentType')}:{$request->route('paymentId')}"),
            Limit::perMinute(30)->by("payment-verify-user:{$request->user()?->id}"),
        ]);
        RateLimiter::for('pay-link-initiate', fn (Request $request) => [
            Limit::perMinute(10)->by('pay_link_initiate_ip:'.$this->clientNetwork($request)),
            Limit::perMinute(10)->by('pay_link:initiate:'.hash('sha256', (string) $request->route('token'))),
        ]);

        // Unauthenticated auth surface — registration / password-reset flows.
        // `/login` is already throttled inline; these mirror it to stop
        // account-creation spam, reset-email bombing, user enumeration and
        // reset-token brute force. Keyed by IP (no authenticated user yet).
        RateLimiter::for('auth-register', fn (Request $request) => Limit::perMinute(10)->by('ip:'.$this->clientNetwork($request)));
        RateLimiter::for('auth-password', fn (Request $request) => Limit::perMinute(5)->by('ip:'.$this->clientNetwork($request)));
        // TCK-634 — la connexion et OAuth, chacun sur son compteur. En `throttle:5,10` et
        // `throttle:60,1` sans préfixe, ils comptaient sous la même signature de visiteur : les
        // appels à `oauth/providers` de la page de connexion épuisaient le quota de la connexion.
        RateLimiter::for('auth-login', fn (Request $request) => Limit::perMinutes(10, 5)->by('login-ip:'.$this->clientNetwork($request)));
        RateLimiter::for('auth-oauth', fn (Request $request) => Limit::perMinute(60)->by('oauth-ip:'.$this->clientNetwork($request)));

        // TCK-589 (ADR-0033 §6) — entrée par téléphone. L'envoi d'un code coûte un SMS
        // et vise un numéro : borné par NUMÉRO (3/15 min, 5/24 h — le plafond Orange
        // est de 3/jour/MSISDN) ET par IP (20/h). La vérification est bornée par
        // numéro seul (10/15 min) : changer d'IP ne rouvre pas la force brute.
        // TCK-622 — la borne PAR NUMÉRO a quitté ce limiteur pour `PhoneSendQuota` : jugée avant le
        // contrôleur, elle comptait les requêtes et non les codes envoyés. Reste la borne par IP,
        // sur toutes les requêtes : elle borne la pulvérisation de numéros, pas un parcours.
        RateLimiter::for('auth-phone-send', fn (Request $request) => Limit::perHour(20)->by('ip:'.$this->clientNetwork($request)));
        // Vérification adverse M1 (c) — sous la MOITIÉ du seuil du verrou
        // (`LoginLock::MAX_FAILURES`) par fenêtre de 15 min : deux fenêtres contiguës
        // tiennent dans une même fenêtre de verrou, et leur somme reste sous le seuil. À 10,
        // un tiers verrouillait le numéro à chaque échéance.
        // TCK-589, vérification adverse m1 — une invitation par SMS dépense un SMS sous
        // l'expéditeur Takussan. Par invitant (toute invitation), par numéro destinataire
        // (seulement quand le lien part par SMS), et une relance par fenêtre et par
        // invitation. Le throttle passe AVANT la liaison de route : `{invitation}` peut
        // n'être encore que l'identifiant.
        RateLimiter::for('invitations-send', function (Request $request): array {
            $limits = [Limit::perHour(self::INVITATIONS_PER_INVITER_PER_HOUR)
                ->by('inviter:'.($request->user()?->getAuthIdentifier() ?? $this->clientNetwork($request)))];

            $bound = $request->route('invitation');
            if ($bound !== null) {
                $invitation = $bound instanceof Invitation ? $bound : Invitation::query()->find($bound);
                $limits[] = Limit::perMinutes(self::INVITATION_RESEND_MINUTES, 1)
                    ->by('invitation:'.($invitation?->getKey() ?? (string) $bound));
                $numero = $invitation !== null && $invitation->email === null ? $invitation->phone : null;
            } else {
                $numero = filled($request->input('email')) ? null : $request->input('phone');
            }

            if (is_string($numero) && trim($numero) !== '') {
                $limits[] = Limit::perDay(self::INVITATIONS_PER_NUMBER_PER_DAY)
                    ->by('invitation-number:'.$this->normalizedPhone($numero));
            }

            return $limits;
        });

        RateLimiter::for('auth-phone-verify', fn (Request $request) => Limit::perMinutes(self::PHONE_VERIFY_WINDOW_MINUTES, self::PHONE_VERIFY_PER_WINDOW)
            ->by('phone:'.self::phoneRateLimitKey($request)));

        // TCK-272 — émission du code e-mail de step-up pour la suppression
        // de compte. Route authentifiée : la clé est l'utilisateur, pas
        // l'IP, pour qu'un NAT partagé ne collabe pas plusieurs comptes.
        // Deux bornes : 3/min contre le martèlement, 10/h contre le
        // mail-bombing sur une adresse dont on détient le jeton. Le service
        // pose en plus un cooldown de 60 s côté cache — le limiteur borne
        // les REQUÊTES, le cooldown borne les E-MAILS.
        RateLimiter::for('account-deletion-step-up', function (Request $request) {
            $key = $request->user() !== null
                ? 'user:'.$request->user()->id
                : 'ip:'.$this->clientNetwork($request);

            // Deux clés distinctes : deux limites de même clé partageraient un seul compteur.
            return [Limit::perMinute(3)->by('min:'.$key), Limit::perHour(10)->by('hour:'.$key)];
        });

        // TCK-592 (verif-592, mineur 9) — poster dans une conversation. La route n'avait aucun
        // limiteur, et chaque note vocale pèse jusqu'à 2 Mo (ADR-0038). Route authentifiée : la clé
        // est l'utilisateur déjà authentifié par `auth:sanctum` (le throttle passe après dans la
        // priorité des middlewares).
        // TCK-2590 (décision 8 du porteur, 2026-11-12) — la sonde de doublon au numéro COMPLET peut
        // signaler une fiche que l'appelant ne lit pas (tout à `null`) : vingt par HEURE et par
        // personne, en plus des vingt par minute de la route. Le préfixe n'y compte pas
        // (`CustomerDuplicateDetector::numeroComplet()`, le prédicat même de la sonde). L'e-mail complet
        // qui désigne une fiche masquée puise dans le même seau, mais après la sonde, dans son contrôleur
        // (troisième porte, nuit du 2026-11-12) ; la création, la mise à jour et la conversion d'une demande
        // aussi (`CustomerDuplicateDetector::budgeterLesSignalementsMasques`).
        RateLimiter::for(CustomerDuplicateDetector::LIMITEUR_DU_NUMERO_COMPLET, fn (Request $request) => CustomerDuplicateDetector::numeroComplet(
            is_string($request->query('phone')) ? $request->query('phone') : null,
        ) !== null
            ? Limit::perHour(CustomerDuplicateDetector::NUMEROS_COMPLETS_PAR_HEURE)
                ->by(CustomerDuplicateDetector::seauDuNumeroComplet($request->user()?->id ?? $this->clientNetwork($request)))
            : Limit::none());

        RateLimiter::for('conversation-message', fn (Request $request) => Limit::perMinute(30)
            ->by($request->user() !== null ? 'user:'.$request->user()->id : $this->visitorRateLimitKey($request)));
        // TCK-2981 (ADR-0132 § 3) — « Joindre par WhatsApp » : par auteur ; chaque invitation coûte un envoi.
        RateLimiter::for('pont-invitation', fn (Request $request) => Limit::perMinute(10)
            ->by($request->user() !== null ? 'user:'.$request->user()->id : $this->visitorRateLimitKey($request)));
    }

    /**
     * TCK-2404 (vérification adverse I1) — rend l'essai que `auth-phone-verify` a compté AVANT la requête, quand elle n'a
     * rien réfuté : la présentation des conditions au compte du Radar suit un code JUSTE (non consommé). Sans ce rendu,
     * l'étape de plus d'un compte du Radar coûtait un essai sur quatre, et un code expiré pendant la lecture suivi d'une
     * faute de frappe finissait en 429 pour 15 min. Le compte reste pris avant la requête, comme pour toutes : un mauvais
     * code compte toujours, et une rafale ne passe pas entre la lecture et l'écriture du seau. Jamais sous zéro.
     */
    public static function refundPhoneVerify(Request $request): void
    {
        $key = ThrottleRequestsByNetwork::namedLimiterKey('auth-phone-verify', 'phone:'.self::phoneRateLimitKey($request));
        if ((int) RateLimiter::attempts($key) > 0) {
            RateLimiter::decrement($key, self::PHONE_VERIFY_WINDOW_MINUTES * 60);
        }
    }

    /**
     * TCK-2939 (ADR-0094, amendement du 2026-11-15 § 5) — les essais que le limiteur `auth-phone-verify` laisse encore
     * à ce numéro dans sa fenêtre (l'essai de la requête en cours déjà compté, avant elle). Lu, jamais écrit.
     */
    public static function phoneVerifyAttemptsLeft(Request $request): int
    {
        $key = ThrottleRequestsByNetwork::namedLimiterKey('auth-phone-verify', 'phone:'.self::phoneRateLimitKey($request));

        return max(0, self::PHONE_VERIFY_PER_WINDOW - (int) RateLimiter::attempts($key));
    }

    /** TCK-589 — la clé d'un limiteur par numéro : le numéro saisi, espaces retirés. */
    /**
     * Le numéro DESTINATAIRE : celui du corps, sinon (M3) celui du compte — `phone/send-otp`
     * sans corps vise le numéro déjà enregistré, et une clé vide aurait mis tous ces envois
     * dans un même seau.
     */
    private static function phoneRateLimitKey(Request $request): string
    {
        // TCK-2390 — la réclamation du Radar vérifie un code du numéro de l'annonceur, que le jeton désigne : le même seau que
        // la connexion par téléphone pour ce numéro (M1 c : la somme des deux entrées reste sous la moitié du verrou). Un
        // jeton mal signé a son propre seau, sans numéro.
        if ($request->routeIs('radar.claims.confirm')) {
            $token = (string) $request->route('token');

            return ClaimLinks::phoneOf($token) ?? 'radar-claim:'.hash('sha256', $token);
        }

        // TCK-2610 (ADR-0094 § 5) — l'invitation par SMS ne porte pas le numéro dans le corps : le seau est celui du numéro
        // de l'invitation, que le jeton désigne (le même que la connexion par téléphone pour ce numéro). Par e-mail, le
        // numéro saisi, comme `auth/phone/verify-code`. Un jeton inconnu a son propre seau, sans numéro.
        if ($request->routeIs('public.invitations.verify-code')) {
            $token = (string) $request->route('token');
            $invitation = Invitation::query()->where('token', $token)->first(['email', 'phone', 'metadata']);
            if ($invitation === null) {
                return 'invitation-code:'.hash('sha256', $token);
            }
            // TCK-2939 (ADR-0094, amendement du 2026-11-15 § 4) — le numéro CORRIGÉ par l'invité, s'il en donne un : le
            // seau est celui du numéro dont le code se vérifie (`SendInvitationCodeRequest::phone()`). Une invitation
            // partagée refuse la correction : son seau reste celui de son numéro.
            $corrige = is_string($request->input('phone')) && ! $invitation->estPartagee()
                ? (preg_replace('/\s+/', '', $request->input('phone')) ?? '')
                : '';
            if ($invitation->email === null && $corrige === '') {
                return preg_replace('/\s+/', '', (string) $invitation->phone) ?? '';
            }
        }

        // TCK-589 p3-1 — le code de preuve part TOUJOURS au numéro du compte : la clé aussi. Un
        // `phone` glissé dans le corps aurait ouvert un seau neuf à chaque appel.
        $phone = $request->routeIs('auth.phone.change-code') ? '' : (string) $request->input('phone');
        if ($phone === '') {
            $phone = (string) ($request->user()?->phone ?? '');
        }

        return preg_replace('/\s+/', '', $phone) ?? '';
    }

    private function normalizedPhone(string $phone): string
    {
        try {
            return PhoneNumber::normalize($phone);
        } catch (\InvalidArgumentException) {
            return preg_replace('/\s+/', '', $phone) ?? $phone;
        }
    }

    private function visitorRateLimitKey(Request $request): string
    {
        // Resolve the Sanctum personal access token directly rather than going
        // through `$request->user('sanctum')`. The throttle middleware runs
        // before ResolveActiveProfile, and the sanctum guard's user resolution
        // does not always succeed at this point of the pipeline (e.g. the
        // session-backed `web` guard fallback returns null first and the
        // guard's request binding may not have been refreshed). Hitting
        // `PersonalAccessToken::findToken()` ourselves is the same DB lookup
        // sanctum performs internally and is unambiguous from anywhere.
        $bearer = $request->bearerToken();
        if (is_string($bearer) && $bearer !== '') {
            $accessToken = PersonalAccessToken::findToken($bearer);
            if ($accessToken !== null && $accessToken->tokenable_id !== null) {
                return 'user:'.$accessToken->tokenable_id;
            }
        }

        // verif-597 m6 — le /64 d'une IPv6, comme l'empreinte visiteur : sinon une adresse neuve
        // du même abonné repart avec un compteur neuf.
        return 'ip:'.$this->clientNetwork($request);
    }

    /**
     * TCK-852 (P37.02) — un flux de calendrier public : 30 par minute et PAR FLUX (le jeton, haché :
     * il ne finit pas en clair dans le cache), plus 600 par minute et par IP contre l'énumération.
     * Par IP seule, une plateforme tierce qui relit les flux de tous ses utilisateurs depuis une
     * même machine recevait 429 au 31ᵉ flux de la minute, et le calendrier cessait de s'y mettre
     * à jour.
     *
     * @return list<Limit>
     */
    private function feedLimits(Request $request): array
    {
        return [
            Limit::perMinute(30)->by('flux:'.hash('sha256', (string) $request->route('token'))),
            Limit::perMinute(600)->by('ip:'.$this->clientNetwork($request)),
        ];
    }

    /**
     * TCK-851 (P37.01) — LA clé par IP de tout limiteur : l'IPv4 entière, le /64 d'une IPv6
     * (`VisitorFingerprint::network`). Un abonné IPv6 dispose d'un /64 entier : sur l'adresse
     * complète, chaque adresse neuve repartait avec un seau neuf. Les débits numériques
     * (`throttle:N,M`) prennent la même clé par `ThrottleRequestsByNetwork`.
     */
    private function clientNetwork(Request $request): string
    {
        return VisitorFingerprint::network((string) $request->ip());
    }

    private function bootObservers(): void
    {
        // TCK-279 — AC1 : seed synchrone des 4 AgencyRole système à la
        // création d'une agence. Doit précéder toute création de profil
        // dans cette agence : `agency_role_id` est NOT NULL.
        Agency::observe(AgencyObserver::class);
        Property::observe(PropertyObserver::class);
        // TCK-598 (ADR-0052 §2) — l'invalidation du cache de la fiche publique, À CÔTÉ de
        // `PropertyObserver` et non dedans : une classe, une responsabilité, et pas de conflit de
        // lignes avec les tickets qui réécrivent l'autre. L'adresse vit sur son propre modèle.
        Property::observe(PropertyPublicCacheObserver::class);
        Address::saved(fn (Address $address) => app(PropertyPublicCacheObserver::class)->adresseModifiee($address));
        Address::deleted(fn (Address $address) => app(PropertyPublicCacheObserver::class)->adresseModifiee($address));
        // TCK-504 — une collaboration peut changer le contact principal que la fiche nomme.
        PropertyCollaborator::created(fn (PropertyCollaborator $c) => app(PropertyPublicCacheObserver::class)->collaborationModifiee($c));
        PropertyCollaborator::updated(fn (PropertyCollaborator $c) => app(PropertyPublicCacheObserver::class)->collaborationModifiee($c, modifiee: true));
        PropertyCollaborator::deleted(fn (PropertyCollaborator $c) => app(PropertyPublicCacheObserver::class)->collaborationModifiee($c));
        Message::observe(MessageObserver::class);
        Favorite::observe(FavoriteObserver::class);
        Review::observe(ReviewObserver::class);
        Lease::observe(LeaseObserver::class);
        // TCK-2960 (ADR-0128 § 2) — une fiche liée à un compte : les salles de ses baux et réservations.
        Customer::observe(SallesDeLaFicheClient::class);
        PropertyVisit::observe(PropertyVisitObserver::class);
        // TCK-594 (ADR-0039 §8) — l'intervention terminée produit sa facture d'intervention.
        MaintenanceRequest::observe(MaintenanceRequestObserver::class);
        User::observe(UserObserver::class);
        PlatformProfile::observe(PlatformProfileObserver::class);
        // TCK-2468 (ADR-0087 §5) — une annonce extraite ou validée est rattachée aux cibles du Radar, après le commit.
        RadarListing::observe(RadarListingTargetObserver::class);
        BookingPayment::observe(PaymentPlatformFeeObserver::class);
        LeasePayment::observe(PaymentPlatformFeeObserver::class);
        Invoice::observe(PaymentPlatformFeeObserver::class);

        // TCK-2957 (ADR-0128 § 1) — le fil d'un objet supprimé se ferme, restauré se rouvre. Une boucle
        // sur le registre, pas une ligne par modèle : un type sujet ajouté à `SujetsDuFil` est couvert.
        foreach (SujetsDuFil::typesSujets() as $type) {
            SujetsDuFil::modele($type)::observe(FermeLeFilDeSonObjet::class);
        }

        // TCK-2969 (ADR-0130 § 7) — un objet clos (ou supprimé) annule ses engagements en cours. Une boucle sur
        // la table « type → clos » de l'observateur : une ligne ajoutée y est branchée sans autre code.
        foreach (array_keys(AnnuleLesEngagementsDeSonObjet::CLOS) as $type) {
            SujetsDuFil::modele($type)::observe(AnnuleLesEngagementsDeSonObjet::class);
        }

        // TCK-2781 — l'index des documents recopie l'agence, la présence et le sujet de leur porteur :
        // ils se réindexent quand l'un change (`DocumentsDuPorteurObserver::COLONNES`).
        foreach (array_keys(DocumentsDuPorteurObserver::COLONNES) as $porteur) {
            $porteur::observe(DocumentsDuPorteurObserver::class);
        }

        // TCK-3202 (P260.04) — un bien, un bail ou une fiche supprimés ferment les liens publics de leurs documents.
        foreach (RevoqueLesLiensDeSesDocuments::PORTEURS as $porteur) {
            $porteur::observe(RevoqueLesLiensDeSesDocuments::class);
        }

        // TCK-266 — onboarding checklist auto-completion observers.
        // Inventory.signed (move-in) → inventory_completed item ;
        // LeasePayment first effective payment → first_payment item.
        Inventory::observe(InventoryOnboardingObserver::class);
        LeasePayment::observe(LeasePaymentOnboardingObserver::class);

        // TCK-105 — purge CDN cache when a media item is deleted or replaced.

        // TCK-585 — une photo de bien neuve est marquée « conversions en WebP » AVANT sa
        // première conversion. Une photo ancienne n'a pas le marqueur et garde ses `.jpg`
        // (cf. `PhotoConversionFormat`).
        Media::creating(fn (Media $media) => PhotoConversionFormat::markNew($media));

        // TCK-601 (ADR-0044 §4) — le registre des demandes de droits se remplit par l'application.
        $registry = PrivacyRegistryObserver::class;
        DataExport::created(fn (DataExport $export) => app($registry)->dataExportCreated($export));
        DataExport::updated(fn (DataExport $export) => app($registry)->dataExportUpdated($export));
        AccountDeletionRequest::created(fn (AccountDeletionRequest $request) => app($registry)->deletionRequestCreated($request));
        AccountDeletionRequest::updated(fn (AccountDeletionRequest $request) => app($registry)->deletionRequestUpdated($request));
        AccountDeletionRequest::deleting(fn (AccountDeletionRequest $request) => app($registry)->deletionRequestDeleting($request));
    }

    private function bootReportingHooks(): void
    {
        // TCK-227 — bump the reporting cache version on agency creation so
        // every cached growth/revenue/cohort key cold-misses next call.
        Agency::created(fn () => PlatformReportingService::bumpCacheVersion());
        // TCK-601 — le modèle du journal est `App\Models\Activity` : un écouteur posé sur la classe
        // spatie ne verrait plus aucune création (l'événement se nomme par classe).
        AuditActivity::created(fn (AuditActivity $activity) => app(DispatchAlerts::class)->handle($activity));
        // TCK-601 (E) — un acte de gouvernance journalisé avertit les autres admins de l'agence.
        AuditActivity::created(fn (AuditActivity $activity) => app(GovernanceAlertService::class)->handle($activity));
        // TCK-600 (ADR-0055 §5) — toute activité écrite pendant une session d'impersonation
        // porte l'opérateur, en plus de son `causer` (la cible). Sur `AuditActivity` (TCK-601) :
        // posé sur la classe spatie, l'écouteur ne verrait plus aucune création.
        AuditActivity::creating(function (AuditActivity $activity): void {
            $context = app(ImpersonationContext::class);
            if ($context->active()) {
                $activity->setAttribute('impersonator_id', $context->impersonatorId());
            }
        });
        // TCK-383 — les écouteurs du scheduler (`RecordScheduledTaskRun`, `RecordScheduledTaskFailure`,
        // `RecordScheduledTaskSkip`) ne sont PAS enregistrés ici, et c'est une correction, pas un oubli.
        //
        // `Application::configure()` appelle `withEvents()` par défaut (Laravel 13) : tout `app/Listeners`
        // est DÉJÀ découvert. La règle exacte est `DiscoverEvents:87` — TOUTE méthode publique que
        // `Str::is('handle*', …)` accepte, plus `__invoke`, dont le premier paramètre est typé. Donc
        // `handle()`, mais aussi `handleRequested()`, `handleOrderCreated()`… et l'écouteur est inscrit
        // sous la forme `Classe@methode`.
        //
        // Le `Event::listen(ScheduledTaskFinished::class, RecordScheduledTaskRun::class)` qui vivait ici
        // en posait donc un SECOND — la forme nue `Classe` se résolvant vers ce même `Classe@handle` —,
        // et l'écouteur tournait deux fois par exécution.
        //
        // Mesuré le 2026-08-27 sur le code de `dev` : une sonde `schedule:run` sur UNE tâche écrivait
        // deux lignes de `scheduled_task_runs`, et `count(Event::getRawListeners()[…])` rendait
        // **2 / 0 / 0** pour `ScheduledTaskFinished` / `Failed` / `Skipped` — seul le premier était
        // écouté, et il l'était deux fois. *Un enregistrement explicite par-dessus une découverte
        // automatique n'est pas une redondance inoffensive : c'est un doublon silencieux.*
    }

    private function bootGatesAndPolicies(): void
    {
        // ADR-0144 § 2 — le court-circuit du super-admin ne vaut que dans la console (`/api/admin/*`) : dans
        // `/app`, il est jugé comme tout compte, sur ses propres profils.
        Gate::before(fn (?User $user) => $user?->agitEnConsole() ? true : null);

        // Spatie Media lives outside App\Models so auto-discovery misses it.
        Gate::policy(Media::class, MediaPolicy::class);

        // TCK-104 — Spatie Activity also lives outside App\Models.
        Gate::policy(Activity::class, ActivityLogPolicy::class);

        // TCK-074 — explicit bind so `$user->can('duplicate', $property)` resolves.
        Gate::policy(Property::class, PropertyPolicy::class);

        // TCK-290 — `AgencyPolicy::update` porte la règle « qui administre
        // cette agence », partagée par `AgencyController` et par
        // `MediaController::authorizeAttach` (upload du logo). L'auto-discovery
        // `App\Models\Agency → App\Policies\AgencyPolicy` la trouverait aussi ;
        // la liaison est écrite ici parce que c'est où ce fichier rend les
        // policies lisibles d'un coup d'œil.
        Gate::policy(Agency::class, AgencyPolicy::class);

        // TCK-085 — group conversation gates (admin-only mutations + system-message immutability).
        Gate::policy(Conversation::class, ConversationPolicy::class);
        // TCK-2969 (ADR-0130 § 2) — l'engagement se lit comme son fil.
        Gate::policy(Commitment::class, CommitmentPolicy::class);

        // TCK-088 — explicit bind for `$user->can('refundDeposit', $lease)`.
        Gate::policy(Lease::class, LeasePolicy::class);

        // TCK-108 — role delegation policy (agency-scoped admin checks).
        Gate::policy(RoleDelegation::class, RoleDelegationPolicy::class);

        // TCK-249 — invitation policy (revoke/resend custom abilities not
        // covered by BasePolicy's CRUD set).
        Gate::policy(Invitation::class, InvitationPolicy::class);

        // TCK-256 — owner invitation gate (custom `invite` ability that
        // takes the Agency as second argument). Bound explicitly because
        // the action is not on the OwnerProfile model itself.
        Gate::policy(OwnerProfile::class, OwnerProfilePolicy::class);

        // TCK-267 — agency upgrade request gates. `create` and `viewAny`
        // both take the Agency as second argument; `view` and `revoke`
        // operate on the request directly. Bound explicitly because the
        // gate signatures don't match the implicit auto-discovery pattern.
        Gate::policy(AgencyUpgradeRequest::class, AgencyUpgradeRequestPolicy::class);

        // TCK-258 — agent profile gates (custom `invite`, `suspend`,
        // `delete` abilities). `invite` takes the Agency as second arg
        // (mirrors OwnerProfilePolicy@invite).
        Gate::policy(AgentProfile::class, AgentProfilePolicy::class);

        // TCK-260 — service provider profile gates (custom `invite`
        // ability that takes the Agency as second arg). Bound explicitly
        // because the action is not on the SP profile itself and the
        // policy lives in App\Policies\Profiles (auto-discovery only
        // probes App\Policies for `App\Models\Profiles\X` → `App\Policies\XPolicy`).
        Gate::policy(ServiceProviderProfile::class, ServiceProviderProfilePolicy::class);

        // TCK-279 — rôles d'agence. `viewAny`, `create` et `assign` prennent
        // l'Agency en second argument (comme AgentProfilePolicy@invite), ce
        // que l'auto-discovery ne devine pas : on lie explicitement.
        Gate::policy(AgencyRole::class, AgencyRolePolicy::class);

        // TCK-306 — les dix policies qui reprennent les `authorizeAccess()` /
        // `authorizeManage()` que 25 contrôleurs redéfinissaient chacun de leur côté
        // (88 appels, la même logique copiée-collée). Elles sont liées ICI plutôt que
        // laissées à l'auto-discovery pour la raison écrite plus haut à propos
        // d'AgencyPolicy : ce fichier est l'endroit où les policies se lisent d'un
        // coup d'œil. `scripts/check-controller-authorization.mjs` vérifie d'ailleurs
        // que chacune y figure — une policy écrite mais jamais liée est un refus muet.
        Gate::policy(Booking::class, BookingPolicy::class);
        Gate::policy(BookingPayment::class, BookingPaymentPolicy::class);
        Gate::policy(Customer::class, CustomerPolicy::class);
        Gate::policy(Document::class, DocumentPolicy::class);
        Gate::policy(Guarantor::class, GuarantorPolicy::class);
        Gate::policy(Inventory::class, InventoryPolicy::class);
        Gate::policy(Invoice::class, InvoicePolicy::class);
        Gate::policy(LeasePayment::class, LeasePaymentPolicy::class);
        Gate::policy(MaintenanceRequest::class, MaintenanceRequestPolicy::class);
        Gate::policy(Payout::class, PayoutPolicy::class);
        Gate::policy(PropertyVisit::class, PropertyVisitPolicy::class);
        // TCK-590 — la boîte « Demandes ». Une policy jamais liée REFUSE tout le monde, sans trace.
        Gate::policy(PropertyContactLead::class, PropertyContactLeadPolicy::class);
        Gate::policy(Task::class, TaskPolicy::class);

        // TCK-597 (ADR-0043 §1) — modérer, lire les signalements, répondre : la règle était
        // recopiée dans six méthodes, et aucune copie ne comparait l'agence de l'avis.
        Gate::policy(Review::class, ReviewPolicy::class);

        // TCK-1701 (P82.04) — indicateurs du tableau de bord et alertes de seuil : une seule règle
        // (`agency.update` sous le profil actif) pour les deux modèles, que l'auto-discovery ne
        // trouverait pas (aucun `KpiConfigPolicy` ni `ThresholdAlertPolicy`).
        Gate::policy(KpiConfig::class, AgencyIndicatorPolicy::class);
        Gate::policy(ThresholdAlert::class, AgencyIndicatorPolicy::class);

        // TCK-098 — property moderation gates (approve, reject, resubmit).
        // Named gates avoid collision with the existing PropertyPolicy.
        // TCK-594 (ADR-0039 §3) — le relevé de gérance n'est pas un modèle.
        Gate::define('viewOwnerStatement', [OwnerStatementPolicy::class, 'view']);
        Gate::define('approve-property', [PropertyModerationPolicy::class, 'approve']);
        Gate::define('reject-property', [PropertyModerationPolicy::class, 'reject']);
        Gate::define('resubmit-property', [PropertyModerationPolicy::class, 'resubmit']);

        // TCK-278 — enregistre une Gate pour chaque `Capability` afin que les
        // appels historiques `$user->can('leases.terminate')` (etc.) résolvent
        // via `MembershipCapabilityResolver`. L'agence cible est dérivée :
        //   1. du second argument de `can()` s'il a un `agency_id`/`agency`,
        //   2. sinon de `$user->activeProfile()->agency_id` (P203.04 : jamais le profil
        //      de la requête quand il est celui d'un autre compte),
        //   3. sinon de `$user->agency_id` (rétrocompat).
        $resolver = app(MembershipCapabilityResolver::class);
        foreach (Capability::cases() as $capability) {
            Gate::define($capability->value, function (User $user, mixed $context = null) use ($capability, $resolver): bool {
                $agency = null;
                if ($context instanceof Agency) {
                    $agency = $context;
                } elseif (is_object($context) && isset($context->agency_id) && $context->agency_id) {
                    $agency = Agency::query()->find($context->agency_id);
                }
                if ($agency === null) {
                    // P203.04 (TCK-2163) — le profil actif de `$user`, pas celui de la requête :
                    // `activeProfile()` rend `null` quand la requête porte le profil d'un autre
                    // compte, qui n'est donc jamais jugé dans l'agence de l'appelant.
                    $profile = $user->activeProfile();
                    if ($profile && isset($profile->agency_id)) {
                        $agency = Agency::query()->find($profile->agency_id);
                    }
                }
                if ($agency === null && $user->agency_id !== null) {
                    $agency = Agency::query()->find($user->agency_id);
                }

                return $resolver->allows($user, $capability, $agency);
            });
        }
    }

    private function bootBladeDirectives(): void
    {
        // TCK-084 — `@currency($amount, $currency)` Blade directive used by
        // PDF templates. Accepts either a Currency enum case or its string
        // value so existing templates that thread `$invoice->currency` (a
        // BackedEnum) keep compiling. Falls back to XOF for legacy rows.
        Blade::directive('currency', function (string $expression): string {
            return "<?php echo \\App\\Support\\Blade\\CurrencyDirective::render({$expression}); ?>";
        });
    }

    private function bootSocialiteProviders(Dispatcher $events): void
    {
        $events->listen(SocialiteWasCalled::class, 'SocialiteProviders\\Facebook\\FacebookExtendSocialite@handle');
    }

    private function bootAuthEventListeners(): void
    {
        // TCK-230 — the email opens on the frontend, but the signature is
        // generated for the API route that ultimately validates it.
        VerifyEmail::createUrlUsing(function (object $notifiable): string {
            $frontend = LienFront::base();
            $apiPath = URL::temporarySignedRoute(
                'verification.verify',
                now()->addMinutes(config('auth.verification.expire', 60)),
                [
                    'id' => $notifiable->getKey(),
                    'hash' => sha1($notifiable->getEmailForVerification()),
                ],
                false
            );

            return $frontend.str_replace('/api/auth/verify-email', '/auth/verify-email', $apiPath);
        });

        // TCK-022: build the password reset URL against the configured
        // frontend URL — avoids depending on a named route defined in
        // another host (`password.reset`).
        ResetPassword::createUrlUsing(function (object $notifiable, string $token): string {
            $frontend = LienFront::base();

            return $frontend.'/auth/reset-password?token='.$token.'&email='.urlencode($notifiable->getEmailForPasswordReset());
        });
    }

    private function bootMailTransports(): void
    {
        // P65.04 (TCK-1074) — le transport `resend` de Laravel passe par `Resend::client()`, dont le
        // Guzzle n'a aucun délai. Celui-ci est le même transport, sur un client borné.
        Mail::extend('resend', fn (array $config) => new ResendTransport(
            BoundedResendClient::make((string) ($config['key'] ?? config('services.resend.key'))),
        ));
    }

    private function bootNotificationChannels(): void
    {
        // TCK-102 — register the `sms` notification channel so any
        // Notification can list `SmsChannel::class` (or simply `'sms'`
        // via Notifiable::notify) in its via() return.
        $this->app->make(ChannelManager::class)->extend('sms', fn ($app) => $app->make(SmsChannel::class));
        // TCK-282 — `whatsapp` channel: any Notification can list it (or
        // route to it via PreferenceResolver::resolveMobileChannel()).
        $this->app->make(ChannelManager::class)->extend('whatsapp', fn ($app) => $app->make(WhatsappChannel::class));
        // models-spec §12 — le canal `app_database` que la spec décrit
        // depuis le 2026-04-13 et que personne n'avait écrit. Il PREND LA PLACE du
        // canal natif `database` : les 29 classes qui le déclarent visaient la table
        // `notifications` de Laravel, écartée par la décision et jamais créée, donc
        // écrivaient dans le vide. Le remplacer plutôt que l'ajouter à côté ferme la
        // faute pour de bon — aucune classe future ne peut retomber dedans.
        $this->app->make(ChannelManager::class)->extend('database', fn ($app) => $app->make(AppDatabaseChannel::class));
    }
}
