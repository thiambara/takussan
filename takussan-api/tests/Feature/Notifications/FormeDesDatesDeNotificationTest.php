<?php

namespace Tests\Feature\Notifications;

use App\Domain\Notifications\NotificationCode;
use App\Events\Accounting\BankStatementFinalized;
use App\Events\Booking\BookingClosed;
use App\Events\Booking\BookingRequested;
use App\Events\Lease\LeaseRenewed;
use App\Events\Maintenance\MaintenanceScheduleChanged;
use App\Events\Maintenance\MaintenanceStatusChanged;
use App\Events\Permissions\RoleDelegationActivated;
use App\Jobs\SendLeasePaymentReminders;
use App\Jobs\SendPropertyVisitReminders;
use App\Listeners\Accounting\NotifyStatementFinalized;
use App\Listeners\Booking\NotifyOnBookingCancelled;
use App\Listeners\Booking\NotifyOnBookingRequested;
use App\Listeners\Maintenance\NotifyMaintenanceParticipants;
use App\Listeners\Permissions\NotifyDelegationActivated;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\BankStatement;
use App\Models\Commitment;
use App\Models\Conversation;
use App\Models\Customer;
use App\Models\Document;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\DossierPiece;
use App\Models\Enums\KycDossierStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\ParticipantRole;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\TaskStatus;
use App\Models\Enums\UserStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Enums\VisitWindow;
use App\Models\KycDossier;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\PropertyCalendarFeed;
use App\Models\PropertyVisit;
use App\Models\RoleDelegation;
use App\Models\Task;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use App\Services\Booking\AnnulationDUnAcompte;
use App\Services\Booking\BookingCounterOfferService;
use App\Services\Booking\BookingDossierService;
use App\Services\Booking\PropertyCalendarSyncService;
use App\Services\Documents\DocumentExpiryReminder;
use App\Services\Kyc\KycExpiryService;
use App\Services\Lease\AbandonDEcheance;
use App\Services\Lease\AnnulationDEncaissement;
use App\Services\Lease\FinDeBailParLaConsole;
use App\Services\Lease\LeaseRenewalService;
use App\Services\Lease\LeaseSignatureService;
use App\Services\Lease\RentReviewService;
use App\Services\Messaging\AvisDEngagement;
use App\Services\Model\BookingService;
use App\Services\Model\LeasePaymentService;
use App\Services\Model\LeaseService;
use App\Services\Model\MaintenanceRequestService;
use App\Services\Visit\VisitNotifier;
use App\Support\Http\DnsResolver;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\Support\OperateursPlateforme;
use Tests\Support\SessionsDImpersonation;
use Tests\TestCase;

/**
 * TCK-1328 (P128.06) — la forme que chaque émetteur RÉEL range pour un paramètre daté : `Y-m-d`
 * pour `date`, un instant ISO 8601 à décalage pour `datetime`.
 *
 * Le front devine la nature d'un paramètre à sa forme (`texteNotification.ts`), l'API la lit dans
 * `NotificationCode::params()` : un émetteur qui rangerait un instant pour une `date` serait rendu
 * en date par l'une et en date et heure par l'autre, sans rouge. Le dernier cas tient la liste :
 * un code daté neuf, sans émetteur éprouvé ici, fait rougir.
 */
class FormeDesDatesDeNotificationTest extends TestCase
{
    use BuildsBookingStakeholders, OperateursPlateforme, RefreshDatabase, SessionsDImpersonation;

    private const DATE = '/^\d{4}-\d{2}-\d{2}$/';

    private const INSTANT = '/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/';

    /** Les codes datés que ce fichier envoie par leur émetteur réel. */
    private const EPROUVES = [
        NotificationCode::LeasePaymentDueSoon,
        NotificationCode::LeasePaymentOverdue,
        NotificationCode::BookingCreated,
        NotificationCode::BookingConfirmed,
        NotificationCode::BookingRejected,
        NotificationCode::BookingCancelled,
        NotificationCode::VisitReminder,
        NotificationCode::VisitRescheduledByVisitor,
        NotificationCode::VisitCancelledByVisitor,
        NotificationCode::VisitRequested,
        NotificationCode::VisitRequestedWindow,
        NotificationCode::VisitCancelledWindow,
        NotificationCode::VisitCancelledByVisitorWindow,
        NotificationCode::VisitConfirmed,
        NotificationCode::VisitRescheduled,
        NotificationCode::VisitCancelled,
        NotificationCode::KycExpiringSoon,
        NotificationCode::RoleDelegationActivated,
        NotificationCode::BankStatementFinalized,
        NotificationCode::MaintenanceStepAcknowledgedScheduled,
        NotificationCode::MaintenanceStepAssignedScheduled,
        NotificationCode::MaintenanceStepInProgressScheduled,
        // TCK-4046 — au prestataire, l'intervention confiée avec son passage.
        NotificationCode::MaintenanceAssignedScheduled,
        NotificationCode::MaintenanceScheduleChanged,
        // TCK-3749 — le passage tombé avec le prestataire.
        NotificationCode::MaintenanceScheduleDropped,
        NotificationCode::PropertyCalendarConflict,
        // TCK-3606 — le bail activé sur des séjours confirmés.
        NotificationCode::LeaseOverlapsConfirmedStays,
        NotificationCode::ImpersonationEnded,
        NotificationCode::AgencyMemberDeletionRequested,
        // TCK-3908 — l'effacement décidé par la plateforme, contesté : avis à l'opérateur.
        NotificationCode::AccountDeletionContested,
        // TCK-2642 — l'avis de révision au bailleur.
        NotificationCode::LeaseRentReviewedLandlord,
        // TCK-3753 — l'avis de renouvellement au bailleur.
        NotificationCode::LeaseRenewedLandlord,
        // TCK-2783 — le rappel d'expiration d'une pièce.
        NotificationCode::DocumentExpiringSoon,
        // TCK-2849 — la visite confirmée par le bailleur, à l'agent.
        NotificationCode::VisitConfirmedByOwner,
        // TCK-2871 — l'avis « Absent » au visiteur (un JOUR, pas d'heure).
        NotificationCode::VisitNoShow,
        // TCK-3603 — l'avis de l'agence suspendue, à la place du rappel.
        NotificationCode::VisitAgencySuspended,
        // TCK-3732 — celui de l'agence fermée, sans personnel ni bailleur.
        NotificationCode::VisitAgencyClosed,
        // TCK-2873 — la contre-offre au client (`valid_until`, un JOUR).
        NotificationCode::BookingCounterOfferReceived,
        // TCK-3535 — l'échéancier émis après l'activation, au locataire.
        NotificationCode::LeasePaymentScheduleIssued,
        // P345.02 — le bail que la console termine, au locataire.
        NotificationCode::LeaseEndedByPlatform,
        // P345.04 — l'échéance abandonnée, au locataire et au bailleur.
        NotificationCode::LeasePaymentWrittenOff,
        NotificationCode::LeasePaymentWrittenOffLandlord,
        // P355.05, P355.07 — le bail activé sur papier, au bailleur ; la ligne ajoutée à la main, au locataire.
        NotificationCode::LeaseActivatedLandlord,
        NotificationCode::LeasePaymentChargesAdded,
        NotificationCode::LeasePaymentRegularizationAdded,
        NotificationCode::LeasePaymentPenaltyAdded,
        // P349.01 — l'encaissement annulé, au locataire et au bailleur.
        NotificationCode::LeasePaymentAnnulled,
        NotificationCode::LeasePaymentAnnulledLandlord,
        // TCK-3755 — l'engagement reporté, au bénéficiaire.
        NotificationCode::CommitmentRescheduled,
        // TCK-3853 — la pièce demandée au client, et sa date limite.
        NotificationCode::BookingDossierPieceRequested,
        // P351.06 et P351.09 — les gestes du bailleur, à l'agence ; sa saisie annulée, à lui.
        NotificationCode::LeaseRentReviewedAgency,
        NotificationCode::LeaseRenewedAgency,
        NotificationCode::BookingPaymentAnnulledLandlord,
    ];

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo(Carbon::parse('2026-10-20 10:00:00', 'UTC'));
        $this->buildStakeholders();
    }

    public function test_les_echeances_de_loyer(): void
    {
        $lease = Lease::factory()->active()->create([
            'signed_at' => now()->subYear(),
            'tenant_id' => Customer::factory()->create(['user_id' => User::factory()->create()->id])->id,
        ]);
        foreach ([now()->addDays(3), now()->subDay()] as $due) {
            LeasePayment::factory()->create([
                'lease_id' => $lease->id,
                'due_date' => $due->toDateString(),
                'status' => PaymentStatus::Pending,
                'paid_at' => null,
            ]);
        }

        app()->call([new SendLeasePaymentReminders, 'handle']);

        $this->assertFormes(NotificationCode::LeasePaymentDueSoon);
        $this->assertFormes(NotificationCode::LeasePaymentOverdue);
    }

    public function test_la_reservation_demandee_confirmee_et_refusee(): void
    {
        $dates = ['start_date' => now()->addDays(10)->toDateString(), 'end_date' => now()->addDays(13)->toDateString()];
        $demandee = $this->bookingOfClient(['status' => BookingStatus::Pending] + $dates);
        $refusee = $this->bookingOfClient(['status' => BookingStatus::Pending, 'start_date' => now()->addDays(20)->toDateString(), 'end_date' => now()->addDays(22)->toDateString()]);

        app(NotifyOnBookingRequested::class)->handle(new BookingRequested($demandee, $this->client->id));
        app(BookingService::class)->confirm($demandee);
        app(BookingService::class)->reject($refusee, 'complet', $this->agent);

        $this->assertFormes(NotificationCode::BookingCreated);
        $this->assertFormes(NotificationCode::BookingConfirmed);
        $this->assertFormes(NotificationCode::BookingRejected);
    }

    public function test_la_reservation_annulee(): void
    {
        $booking = $this->bookingOfClient([
            'status' => BookingStatus::Cancelled,
            'start_date' => now()->addDays(10)->toDateString(),
            'end_date' => now()->addDays(13)->toDateString(),
        ]);

        app(NotifyOnBookingCancelled::class)->handle(new BookingClosed($booking, BookingClosed::REASON_CANCELLED, $this->client->id));

        $this->assertFormes(NotificationCode::BookingCancelled);
    }

    public function test_les_visites(): void
    {
        $this->freezeSecond(); // TCK-3652 — confirmée 24 h pile avant : une seconde de moins, et ce rappel n'est pas dû
        $visit = PropertyVisit::factory()->create([
            'property_id' => $this->property->id,
            'agent_id' => $this->agent->id,
            'visitor_id' => $this->client->id,
            'status' => VisitStatus::Confirmed,
            'scheduled_at' => now()->addDay(),
        ]);
        $notifier = app(VisitNotifier::class);

        $notifier->requested($visit);
        $notifier->confirmed($visit);
        $notifier->rescheduledByAgency($visit);
        $notifier->cancelledByAgency($visit);
        $notifier->rescheduledByVisitor($visit);
        $notifier->cancelledByVisitor($visit);
        $notifier->confirmedByOwner($visit, $this->client); // TCK-2849
        $notifier->noShow($visit); // TCK-2871
        app()->call([new SendPropertyVisitReminders, 'handle']);
        $this->property->agency->forceFill(['status' => AgencyStatus::Suspended])->save(); // TCK-3603
        app()->call([new SendPropertyVisitReminders, 'handle']);
        // TCK-3732 — fermée, sans personnel ni bailleur ; un seul de ces deux avis part par créneau.
        $visit->fresh()->forceFill(['metadata' => []])->save();
        $agence = $this->property->agency;
        foreach ([AgencyAdminProfile::class, AgentProfile::class, OwnerProfile::class] as $profil) {
            $profil::query()->where('agency_id', $agence->id)->delete();
        }
        $agence->forceFill(['status' => AgencyStatus::Inactive])->save();
        app()->call([new SendPropertyVisitReminders, 'handle']);

        foreach ([NotificationCode::VisitRequested, NotificationCode::VisitConfirmed, NotificationCode::VisitRescheduled,
            NotificationCode::VisitCancelled, NotificationCode::VisitReminder,
            NotificationCode::VisitRescheduledByVisitor, NotificationCode::VisitCancelledByVisitor,
            NotificationCode::VisitConfirmedByOwner /* TCK-2849 */, NotificationCode::VisitNoShow /* TCK-2871 */,
            NotificationCode::VisitAgencySuspended /* TCK-3603 */, NotificationCode::VisitAgencyClosed /* TCK-3732 */] as $code) {
            $this->assertFormes($code);
        }
    }

    /** TCK-2502 — la demande par tranche porte un JOUR (`date`), pas un instant. */
    public function test_la_visite_demandee_par_tranche(): void
    {
        $visit = PropertyVisit::factory()->create([
            'property_id' => $this->property->id,
            'agent_id' => $this->agent->id,
            'visitor_id' => $this->client->id,
            'status' => VisitStatus::Scheduled,
            'scheduled_at' => VisitWindow::Morning->startOn(now()->addDays(2)->format('Y-m-d'))->utc(),
            'preferred_window' => VisitWindow::Morning,
        ]);

        $notifier = app(VisitNotifier::class);
        $notifier->requested($visit);
        $notifier->cancelledByAgency($visit);
        $notifier->cancelledByVisitor($visit);

        $this->assertFormes(NotificationCode::VisitRequestedWindow);
        $this->assertFormes(NotificationCode::VisitCancelledWindow);
        $this->assertFormes(NotificationCode::VisitCancelledByVisitorWindow);
    }

    public function test_l_echeance_du_dossier_kyc(): void
    {
        $agency = Agency::factory()->create(['is_verified' => true]);
        AgencyAdminProfile::factory()->create(['user_id' => User::factory()->create()->id, 'agency_id' => $agency->id]);
        KycDossier::query()->create([
            'subject_type' => Agency::class,
            'subject_id' => $agency->id,
            'status' => KycDossierStatus::Verified,
            'reviewed_at' => now(),
            'expires_at' => now()->addDays(20)->startOfDay(),
            'metadata' => [],
        ]);

        app(KycExpiryService::class)->run();

        $this->assertFormes(NotificationCode::KycExpiringSoon);
    }

    /** TCK-2783 — le rappel d'expiration d'une pièce de « Mes pièces ». */
    public function test_l_echeance_d_une_piece(): void
    {
        $user = User::factory()->create();
        Document::factory()->create([
            'documentable_type' => User::class,
            'documentable_id' => $user->id,
            'uploaded_by' => $user->id,
            'expiry_date' => Document::today()->addDays(7)->toDateString(),
        ]);

        app(DocumentExpiryReminder::class)->run();

        $this->assertFormes(NotificationCode::DocumentExpiringSoon);
    }

    public function test_la_delegation_activee(): void
    {
        $delegation = RoleDelegation::factory()->parUnAdmin()->create(['ends_at' => now()->addDays(5)->endOfDay()]);

        app(NotifyDelegationActivated::class)->handle(new RoleDelegationActivated($delegation));

        $this->assertFormes(NotificationCode::RoleDelegationActivated);
    }

    public function test_le_releve_finalise(): void
    {
        $statement = BankStatement::factory()->create([
            'agency_id' => $this->agency->id,
            'finalized_by' => $this->agent->id,
        ]);

        app(NotifyStatementFinalized::class)->handle(new BankStatementFinalized($statement));

        $this->assertFormes(NotificationCode::BankStatementFinalized);
    }

    public function test_les_etapes_d_intervention_planifiees(): void
    {
        $requester = User::factory()->create();
        $request = MaintenanceRequest::factory()->create([
            'property_id' => $this->property->id,
            'requester_id' => $requester->id,
            'scheduled_at' => now()->addDays(2),
        ]);
        $listener = app(NotifyMaintenanceParticipants::class);
        $steps = [MaintenanceStatus::Open, MaintenanceStatus::Acknowledged, MaintenanceStatus::Assigned, MaintenanceStatus::InProgress];

        for ($i = 1; $i < count($steps); $i++) {
            $listener->handle(new MaintenanceStatusChanged($request, $steps[$i - 1], $steps[$i], $this->agent));
        }

        $this->assertFormes(NotificationCode::MaintenanceStepAcknowledgedScheduled);
        $this->assertFormes(NotificationCode::MaintenanceStepAssignedScheduled);
        $this->assertFormes(NotificationCode::MaintenanceStepInProgressScheduled);
    }

    /** TCK-2012 (P184.01) — le passage fixé ou déplacé. */
    public function test_le_passage_d_intervention_deplace(): void
    {
        $request = MaintenanceRequest::factory()->create([
            'property_id' => $this->property->id,
            'requester_id' => User::factory()->create()->id,
            'scheduled_at' => now()->addDays(2),
        ]);

        app(NotifyMaintenanceParticipants::class)->handleScheduleChanged(new MaintenanceScheduleChanged($request, $this->agent));

        $this->assertFormes(NotificationCode::MaintenanceScheduleChanged);

        // TCK-3749 — retiré sans remplaçant, par le chemin réel de l'agence.
        $request->forceFill(['assigned_to' => $this->agent->id])->save();
        app(MaintenanceRequestService::class)->assign($request, null, $this->agent);
        $this->assertFormes(NotificationCode::MaintenanceScheduleDropped);

        // TCK-4046 — confié avec un passage à venir.
        $request->forceFill(['scheduled_at' => now()->addDays(2)])->save();
        app(MaintenanceRequestService::class)->assign($request, $this->agent, null);
        $this->assertFormes(NotificationCode::MaintenanceAssignedScheduled);
    }

    public function test_le_conflit_de_calendrier(): void
    {
        $this->bookingOfClient([
            'status' => BookingStatus::Confirmed, 'confirmed_at' => now(),
            'start_date' => now()->addDays(10)->toDateString(), 'end_date' => now()->addDays(13)->toDateString(),
        ]);
        $this->app->instance(DnsResolver::class, new class extends DnsResolver
        {
            public function resolve(string $host): array
            {
                return ['93.184.216.34'];
            }
        });
        Http::fake(['cal.example.com/*' => Http::response(implode("\r\n", [
            'BEGIN:VCALENDAR', 'VERSION:2.0', 'BEGIN:VEVENT', 'UID:x@airbnb',
            'DTSTART;VALUE=DATE:'.now()->addDays(12)->format('Ymd'),
            'DTEND;VALUE=DATE:'.now()->addDays(14)->format('Ymd'),
            'END:VEVENT', 'END:VCALENDAR',
        ])."\r\n")]);
        $feed = PropertyCalendarFeed::query()->create([
            'property_id' => $this->property->id,
            'url' => 'https://cal.example.com/export/abc.ics',
            'url_host' => 'cal.example.com',
            'label' => 'Airbnb',
        ]);

        app(PropertyCalendarSyncService::class)->sync($feed);

        $this->assertFormes(NotificationCode::PropertyCalendarConflict);
    }

    public function test_le_bail_active_sur_un_sejour_confirme(): void
    {
        $this->bookingOfClient([
            'status' => BookingStatus::Confirmed, 'kind' => BookingKind::Stay,
            'start_date' => now()->addDays(12), 'end_date' => now()->addDays(14),
        ]);
        app(LeaseService::class)->activate(Lease::factory()->create([
            'property_id' => $this->property->id, 'agency_id' => $this->agency->id, 'landlord_id' => $this->landlord->id,
            'status' => LeaseStatus::Draft, 'start_date' => now()->addDays(10), 'end_date' => now()->addYear(),
        ]));

        $this->assertFormes(NotificationCode::LeaseOverlapsConfirmedStays);
    }

    public function test_la_fin_d_une_impersonation(): void
    {
        ['operateur' => $operateur] = $this->ouvrirUneSession();
        $this->travel(3)->minutes();

        $this->commeOperateur($operateur)->postJson('/api/admin/impersonate/stop')->assertOk();

        $this->assertFormes(NotificationCode::ImpersonationEnded);
    }

    public function test_l_effacement_demande_par_un_membre_au_portefeuille_ouvert(): void
    {
        AgencyAdminProfile::factory()->create(['user_id' => User::factory()->create()->id, 'agency_id' => $this->agency->id]);
        Task::factory()->forCustomer(Customer::factory()->create(['agency_id' => $this->agency->id]))->create([
            'assigned_to_id' => $this->agent->id,
            'status' => TaskStatus::Open,
        ]);

        app(AccountDeletionService::class)->requestDeletion($this->agent);

        $this->assertFormes(NotificationCode::AgencyMemberDeletionRequested);
    }

    /** TCK-2642 — la révision de loyer, revue par l'admin d'agence : le bailleur est prévenu, `effective_date` en date. */
    public function test_la_contestation_d_un_effacement_decide_par_la_plateforme(): void
    {
        $compte = User::factory()->create();
        $suppressions = app(AccountDeletionService::class);
        $suppressions->requestDeletion($compte, 'Compte frauduleux', null, 'operator', $this->operateur(PlatformProfileLevel::SuperAdmin));

        $suppressions->cancelDeletion($compte);

        $this->assertFormes(NotificationCode::AccountDeletionContested);
    }

    public function test_la_revision_de_loyer_au_bailleur(): void
    {
        $lease = Lease::factory()->active()->create([
            'landlord_id' => User::factory()->create()->id,
            'monthly_rent' => 200_000,
            'start_date' => now()->subMonths(13)->toDateString(),
            'end_date' => now()->addMonths(11)->toDateString(),
        ]);

        app(RentReviewService::class)->review($lease, User::factory()->create(), [
            'new_rent' => 205_000, 'reason' => 'Révision annuelle', 'effective_date' => now()->addMonth()->toDateString(),
        ]);

        $this->assertFormes(NotificationCode::LeaseRentReviewedLandlord);
    }

    /** TCK-3753 — le renouvellement sans signature : `start_date` et `end_date` en date. */
    public function test_le_renouvellement_au_bailleur(): void
    {
        $lease = Lease::factory()->active()->create([
            'landlord_id' => User::factory()->create()->id,
            'start_date' => now()->subYear()->toDateString(),
            'end_date' => now()->addMonth()->toDateString(),
        ]);

        app(LeaseRenewalService::class)->renew($lease, ['end_date' => now()->addYear()->toDateString()], User::factory()->create());

        $this->assertFormes(NotificationCode::LeaseRenewedLandlord);
    }

    /** TCK-2873 — la contre-offre sur une offre d'achat : `valid_until` est un jour. */
    public function test_la_contre_offre_au_client(): void
    {
        $offre = $this->bookingOfClient(['kind' => BookingKind::Offer, 'status' => BookingStatus::Pending, 'start_date' => null, 'end_date' => null]);

        app(BookingCounterOfferService::class)->propose($offre, ['amount' => 90_000_000], $this->agent);

        $this->assertFormes(NotificationCode::BookingCounterOfferReceived);
    }

    /** TCK-3535 — l'échéancier émis après l'activation : `due_date` est un jour. */
    public function test_l_echeancier_emis_apres_l_activation(): void
    {
        $lease = Lease::factory()->active()->create([
            'tenant_id' => Customer::factory()->create(['user_id' => User::factory()->create()->id])->id,
        ]);

        app(LeaseService::class)->generateSchedule($lease);

        $this->assertFormes(NotificationCode::LeasePaymentScheduleIssued);
    }

    /** P345.02 — la fin de bail décidée par la console : `effective_date` est un jour. */
    public function test_la_fin_de_bail_par_la_console_au_locataire(): void
    {
        $hote = User::factory()->hoteIndividuel()->create();
        $bail = Lease::factory()->active()->create([
            'landlord_id' => $hote->id,
            'agency_id' => $hote->agencyAdminProfiles()->value('agency_id'),
            'tenant_id' => Customer::factory()->create(['user_id' => User::factory()->create()->id])->id,
            'type' => LeaseType::ResidentialRent,
            'end_date' => null,
        ]);
        $hote->forceFill(['status' => UserStatus::Blocked])->save();

        app(FinDeBailParLaConsole::class)->finir($bail, $this->agent, 'Hôte bloqué.');

        $this->assertFormes(NotificationCode::LeaseEndedByPlatform);
    }

    /** P345.04 — l'échéance abandonnée : `due_date` est un jour. */
    public function test_l_echeance_abandonnee_au_locataire_et_au_bailleur(): void
    {
        $echeance = LeasePayment::factory()->create([
            'lease_id' => Lease::factory()->active()->create([
                'landlord_id' => User::factory()->create()->id,
                'tenant_id' => Customer::factory()->create(['user_id' => User::factory()->create()->id])->id,
            ])->id,
            'payment_type' => LeasePaymentType::Rent,
            'status' => PaymentStatus::Late,
            'paid_at' => null,
        ]);

        app(AbandonDEcheance::class)->abandonner($echeance, $this->agent, 'Dette irrécouvrable.');

        $this->assertFormes(NotificationCode::LeasePaymentWrittenOff);
        $this->assertFormes(NotificationCode::LeasePaymentWrittenOffLandlord);
    }

    /** P349.01 — l'encaissement saisi par erreur, annulé : `paid_at` et `due_date` sont des jours. */
    public function test_l_encaissement_annule_au_locataire_et_au_bailleur(): void
    {
        $echeance = LeasePayment::factory()->create([
            'lease_id' => Lease::factory()->active()->create([
                'landlord_id' => User::factory()->create()->id,
                'tenant_id' => Customer::factory()->create(['user_id' => User::factory()->create()->id])->id,
            ])->id,
            'payment_type' => LeasePaymentType::Rent,
            'status' => PaymentStatus::Paid,
            'paid_at' => now()->subDay(),
            'marked_paid_at' => now()->subDay(),
        ]);

        app(AnnulationDEncaissement::class)->annuler($echeance, $this->agent, 'Mauvaise ligne.');

        $this->assertFormes(NotificationCode::LeasePaymentAnnulled);
        $this->assertFormes(NotificationCode::LeasePaymentAnnulledLandlord);
    }

    /** P355.05, P355.07 — les dates du bail activé sur papier, et l'échéance d'une ligne ajoutée à la main, sont des jours. */
    public function test_le_bail_active_sur_papier_et_la_ligne_ajoutee(): void
    {
        Storage::fake(config('media-library.disk_name'));
        $bail = Lease::factory()->create([
            'landlord_id' => User::factory()->create()->id,
            'agency_id' => $this->agent->agency_id,
            'tenant_id' => Customer::factory()->create(['user_id' => User::factory()->create()->id])->id,
        ]);
        $actif = app(LeaseSignatureService::class)->signOnPaper($bail, UploadedFile::fake()->create('bail.pdf', 20, 'application/pdf'), $this->agent);
        $this->assertFormes(NotificationCode::LeaseActivatedLandlord);

        foreach (['charges' => NotificationCode::LeasePaymentChargesAdded, 'regularization' => NotificationCode::LeasePaymentRegularizationAdded, 'penalty' => NotificationCode::LeasePaymentPenaltyAdded] as $type => $code) {
            app(LeasePaymentService::class)->create($actif, $this->agent, [
                'amount' => 10_000, 'payment_type' => $type, 'period_start' => '2026-10-01', 'period_end' => '2026-10-31', 'due_date' => '2026-10-31',
            ]);
            $this->assertFormes($code);
        }
    }

    /** TCK-3755 — l'engagement reporté : `due_at` est un instant. */
    public function test_l_engagement_reporte_au_beneficiaire(): void
    {
        $fil = Conversation::factory()->create();
        $fil->participants()->attach($this->client->id, ['role' => ParticipantRole::Member->value, 'joined_at' => now()]);
        $engagement = Commitment::factory()->create([
            'conversation_id' => $fil->id, 'beneficiary_id' => $this->client->id, 'due_at' => now()->addDays(4),
        ]);

        app(AvisDEngagement::class)->reporte($engagement, $this->agent);

        $this->assertFormes(NotificationCode::CommitmentRescheduled);
    }

    /** TCK-3853 — la pièce demandée : `deadline` est un instant. */
    public function test_la_piece_demandee_au_client(): void
    {
        $candidature = $this->bookingOfClient([
            'status' => BookingStatus::Pending, 'kind' => BookingKind::Application, 'start_date' => now()->addDays(30)->toDateString(), 'end_date' => null,
        ]);

        app(BookingDossierService::class)->request($candidature, DossierPiece::Payslips, $this->agent);

        $this->assertFormes(NotificationCode::BookingDossierPieceRequested);
    }

    /** P351.06, P351.09 — des jours, au bail révisé ou renouvelé par le bailleur, et à son acompte annulé. */
    public function test_les_gestes_du_bailleur(): void
    {
        $lease = Lease::factory()->active()->create([
            'property_id' => $this->property->id, 'agency_id' => $this->agency->id, 'landlord_id' => $this->landlord->id, 'agent_id' => $this->agent->id,
            'monthly_rent' => 200_000, 'start_date' => now()->subMonths(13)->toDateString(), 'end_date' => now()->addMonths(11)->toDateString(),
        ]);
        app(RentReviewService::class)->review($lease, $this->landlord, ['new_rent' => 205_000, 'reason' => 'Révision annuelle', 'effective_date' => now()->addMonth()->toDateString()]);
        $this->assertFormes(NotificationCode::LeaseRentReviewedAgency);
        event(new LeaseRenewed($lease, $lease->fresh(), [], $this->landlord));
        $this->assertFormes(NotificationCode::LeaseRenewedAgency);

        $acompte = $this->paidDeposit($this->bookingOfClient(['status' => BookingStatus::Confirmed]));
        $acompte->forceFill(['collector_id' => $this->landlord->id])->saveQuietly();
        app(AnnulationDUnAcompte::class)->annuler($acompte, $this->agencyAdmin($this->agency), 'Mauvaise ligne.');
        $this->assertFormes(NotificationCode::BookingPaymentAnnulledLandlord);
    }

    public function test_chaque_code_date_du_catalogue_est_eprouve_ici(): void
    {
        $dates = array_values(array_filter(
            NotificationCode::cases(),
            fn (NotificationCode $code) => array_intersect(
                $code->params() + $code->optionalParams(),
                [NotificationCode::PARAM_DATE, NotificationCode::PARAM_DATETIME],
            ) !== [],
        ));

        $this->assertEqualsCanonicalizing(
            array_map(fn (NotificationCode $c) => $c->value, $dates),
            array_map(fn (NotificationCode $c) => $c->value, self::EPROUVES),
            'un code à paramètre daté sans émetteur éprouvé par ce fichier',
        );
    }

    /** Au moins une ligne de ce code, et chaque paramètre daté dans la forme de sa nature. */
    private function assertFormes(NotificationCode $code): void
    {
        $lignes = AppNotification::query()->where('code', $code->value)->get();
        $this->assertNotEmpty($lignes, "{$code->value} : aucune ligne écrite par son émetteur");

        foreach ($lignes as $ligne) {
            foreach ($code->params() + $code->optionalParams() as $nom => $nature) {
                $valeur = $ligne->params[$nom] ?? null;
                if ($nature === NotificationCode::PARAM_DATE) {
                    $this->assertMatchesRegularExpression(self::DATE, (string) $valeur, "{$code->value}.{$nom} (date)");
                } elseif ($nature === NotificationCode::PARAM_DATETIME) {
                    $this->assertMatchesRegularExpression(self::INSTANT, (string) $valeur, "{$code->value}.{$nom} (datetime)");
                }
            }
        }
    }
}
