<?php

namespace Tests\Feature\Jobs;

use App\Jobs\EscalateUrgentMaintenanceJob;
use App\Jobs\Invoice\SendOverdueRemindersJob;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\MaintenancePriority;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\PayoutStatus;
use App\Models\Invoice;
use App\Models\MaintenanceRequest;
use App\Models\MessageRelay;
use App\Models\NotificationPreference;
use App\Models\OwnerWeeklyDigest;
use App\Models\Payout;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Notifications\InvoiceOverdueReminderNotification;
use App\Notifications\OwnerWeeklyDigestNotification;
use App\Notifications\UrgentMaintenanceCreatedNotification;
use App\Services\Notifications\PreferenceResolver;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Testing\Fakes\NotificationFake;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Spatie\Activitylog\Models\Activity;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\Pont\FauxCanal;
use Tests\TestCase;

/**
 * P282.07 (TCK-3494) — un avis dont l'envoi lève avant la file rend sa marque : il part au passage suivant, une seule
 * fois, et n'arrête pas les autres. Un résumé que WhatsApp a pu porter ne se renvoie pas.
 */
class MarqueRendueAvantLaFileTest extends TestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    /** @var list<int> les comptes dont l'envoi lève */
    public array $enPanne = [];

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-11-23 09:00:00');
        $test = $this;
        Notification::swap(new class($test) extends NotificationFake
        {
            public function __construct(private readonly MarqueRendueAvantLaFileTest $test) {}

            public function sendNow($notifiables, $notification, ?array $channels = null): void
            {
                foreach (is_iterable($notifiables) ? $notifiables : [$notifiables] as $destinataire) {
                    if (in_array((int) $destinataire->id, $this->test->enPanne, true)) {
                        throw new RuntimeException('file injoignable');
                    }
                    parent::sendNow($destinataire, $notification, $channels);
                }
            }
        });
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    public function test_une_escalade_en_echec_repart_au_passage_suivant_une_seule_fois(): void
    {
        [$premiere, $adminA] = $this->urgence();
        [$seconde, $adminB] = $this->urgence();
        $this->enPanne = [$adminA->id];

        $this->assertTrue($this->leve(fn () => (new EscalateUrgentMaintenanceJob)->handle()));

        $this->assertArrayNotHasKey(MaintenanceRequest::ESCALATED_AT, $premiere->fresh()->metadata, 'aucun avis parti : la marque se rend');
        $this->assertArrayHasKey(MaintenanceRequest::URGENT_SINCE, $premiere->fresh()->metadata);
        $this->assertArrayHasKey(MaintenanceRequest::ESCALATED_AT, $seconde->fresh()->metadata);

        $this->enPanne = [];
        (new EscalateUrgentMaintenanceJob)->handle();
        (new EscalateUrgentMaintenanceJob)->handle();
        Notification::assertSentToTimes($adminA, UrgentMaintenanceCreatedNotification::class, 1);
        Notification::assertSentToTimes($adminB, UrgentMaintenanceCreatedNotification::class, 1);
    }

    /** Un des administrateurs a son avis : la marque reste, sinon il le recevrait deux fois. */
    public function test_une_escalade_partie_a_l_un_des_administrateurs_ne_repart_pas(): void
    {
        [$demande, $adminA] = $this->urgence(principal: false);
        $agence = $demande->property->agency;
        $adminB = User::factory()->create();
        AgencyAdminProfile::query()->create(['user_id' => $adminB->id, 'agency_id' => $agence->id]);
        $this->enPanne = [$adminA->id];

        $this->assertTrue($this->leve(fn () => (new EscalateUrgentMaintenanceJob)->handle()));
        (new EscalateUrgentMaintenanceJob)->handle();

        $this->assertArrayHasKey(MaintenanceRequest::ESCALATED_AT, $demande->fresh()->metadata);
        Notification::assertSentToTimes($adminB, UrgentMaintenanceCreatedNotification::class, 1);
    }

    /** @return array<string, array{PayoutStatus}> */
    public static function rappelsDeReversement(): array
    {
        return ['échu' => [PayoutStatus::Scheduled], 'à approuver' => [PayoutStatus::AwaitingApproval]];
    }

    #[DataProvider('rappelsDeReversement')]
    public function test_un_rappel_de_reversement_en_echec_repart_au_passage_suivant_une_seule_fois(PayoutStatus $statut): void
    {
        $destinataires = [];
        $reversements = [];
        foreach ([0, 1] as $i) {
            $agence = $this->moneyAgency();
            $prepare = $this->agencyAgent($agence);
            $destinataires[$i] = $statut === PayoutStatus::AwaitingApproval ? $this->agencyAdmin($agence) : $prepare;
            $reversements[$i] = Payout::factory()->create([
                'agency_id' => $agence->id, 'landlord_id' => $this->landlordOf($agence)->id, 'issued_by_id' => $prepare->id,
                'status' => $statut, 'scheduled_at' => now()->subDay(), 'metadata' => ['note' => 'gardée'],
                'created_at' => now()->subDays(5),
            ]);
        }
        $this->enPanne = [$destinataires[0]->id];

        $this->artisan('payouts:remind-due')->assertFailed();

        $this->assertSame('gardée', $reversements[0]->fresh()->metadata['note']);
        Notification::assertNotSentTo($destinataires[0], CodedNotification::class);
        Notification::assertSentToTimes($destinataires[1], CodedNotification::class, 1);

        $this->enPanne = [];
        $this->artisan('payouts:remind-due')->assertSuccessful();
        $this->artisan('payouts:remind-due')->assertSuccessful();
        Notification::assertSentToTimes($destinataires[0], CodedNotification::class, 1);
        Notification::assertSentToTimes($destinataires[1], CodedNotification::class, 1);
    }

    public function test_une_relance_de_facture_en_echec_rend_sa_date_son_compte_et_sa_trace(): void
    {
        [$premiere, $clientA] = $this->factureEnRetard();
        [$seconde, $clientB] = $this->factureEnRetard();
        $this->enPanne = [$clientA->id];

        $this->assertTrue($this->leve(fn () => app()->call([new SendOverdueRemindersJob, 'handle'])));

        $rendue = $premiere->fresh();
        $this->assertSame(0, (int) $rendue->reminders_sent_count);
        $this->assertNull($rendue->last_reminder_sent_at);
        $this->assertSame(InvoiceStatus::Sent, $rendue->status);
        $this->assertSame(0, $this->relances($premiere), 'la trace dit partie une relance qui ne l\'est pas');
        $this->assertSame(1, (int) $seconde->fresh()->reminders_sent_count);
        $this->assertSame(1, $this->relances($seconde));

        $this->enPanne = [];
        app()->call([new SendOverdueRemindersJob, 'handle']);
        app()->call([new SendOverdueRemindersJob, 'handle']);
        Notification::assertSentToTimes($clientA, InvoiceOverdueReminderNotification::class, 1);
        Notification::assertSentToTimes($clientB, InvoiceOverdueReminderNotification::class, 1);
        $this->assertSame(1, (int) $premiere->fresh()->reminders_sent_count);
        $this->assertSame(1, $this->relances($premiere));
        $this->assertSame(InvoiceStatus::Overdue, $premiere->fresh()->status);
    }

    public function test_un_resume_en_echec_par_courriel_repart_a_la_relance_une_seule_fois(): void
    {
        $bailleurA = $this->bailleurAbonne(PreferenceResolver::CHANNEL_EMAIL);
        $bailleurB = $this->bailleurAbonne(PreferenceResolver::CHANNEL_EMAIL);
        $this->enPanne = [$bailleurA->id];

        $this->artisan('owners:weekly-digest')->assertFailed();
        $this->assertSame([$bailleurB->id], OwnerWeeklyDigest::query()->pluck('user_id')->map(fn ($id): int => (int) $id)->all());

        $this->enPanne = [];
        $this->artisan('owners:weekly-digest')->assertSuccessful();
        $this->artisan('owners:weekly-digest')->assertSuccessful();
        Notification::assertSentToTimes($bailleurA, OwnerWeeklyDigestNotification::class, 1);
        Notification::assertSentToTimes($bailleurB, OwnerWeeklyDigestNotification::class, 1);
    }

    /** Le gabarit est parti, l'écriture du relais lève : rien ne prouve que le bailleur ne l'a pas reçu. */
    public function test_un_resume_que_whatsapp_a_pu_porter_ne_repart_pas(): void
    {
        $bailleur = $this->bailleurAbonne(PreferenceResolver::CHANNEL_WHATSAPP);
        $bailleur->forceFill(['phone' => '+221770000001', 'phone_verified_at' => now()])->save();
        FauxCanal::remettreAZero();
        FauxCanal::$gabarits = true;
        config()->set('messagerie.canaux.'.FauxCanal::NOM, ['actif' => true, 'pilote' => FauxCanal::class]);
        config()->set('messagerie.repli', [FauxCanal::NOM]);
        $enPanne = true;
        MessageRelay::creating(function () use (&$enPanne): void {
            if ($enPanne) {
                throw new RuntimeException('base injoignable');
            }
        });

        $this->artisan('owners:weekly-digest')->assertFailed();
        $enPanne = false;
        $this->artisan('owners:weekly-digest')->assertSuccessful();

        $this->assertCount(1, FauxCanal::$envois);
        $this->assertSame(1, OwnerWeeklyDigest::query()->where('user_id', $bailleur->id)->count());
        Notification::assertNothingSentTo($bailleur);
    }

    /** @return array{MaintenanceRequest, User} */
    private function urgence(bool $principal = true): array
    {
        $agence = Agency::factory()->create();
        $admin = User::factory()->create();
        AgencyAdminProfile::query()->create(['user_id' => $admin->id, 'agency_id' => $agence->id]);
        $agence->update(['primary_admin_id' => $principal ? $admin->id : null]);
        $demande = MaintenanceRequest::factory()->create([
            'property_id' => Property::factory()->create(['agency_id' => $agence->id])->id,
            'priority' => MaintenancePriority::Urgent->value, 'status' => MaintenanceStatus::Open->value,
            'created_at' => now()->subHours(2),
            'metadata' => [MaintenanceRequest::URGENT_SINCE => now()->subHours(2)->toIso8601String()],
        ]);

        return [$demande, $admin];
    }

    /** @return array{Invoice, User} */
    private function factureEnRetard(): array
    {
        $client = User::factory()->create();
        $facture = Invoice::factory()->sent()->create([
            'customer_id' => Customer::factory()->create(['user_id' => $client->id])->id,
            'due_date' => now()->subDays(3)->toDateString(),
        ]);

        return [$facture, $client];
    }

    private function relances(Invoice $facture): int
    {
        return Activity::query()->whereMorphedTo('subject', $facture)->where('event', 'invoice_reminder_sent')->count();
    }

    private function bailleurAbonne(string $canal): User
    {
        $bailleur = User::factory()->create();
        $agence = Agency::factory()->create();
        OwnerProfile::query()->firstOrCreate(['user_id' => $bailleur->id, 'agency_id' => $agence->id]);
        Property::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $agence->id]);
        NotificationPreference::query()->updateOrCreate(
            ['user_id' => $bailleur->id, 'event_type' => PreferenceResolver::OWNER_WEEKLY_DIGEST, 'channel' => $canal],
            ['enabled' => true],
        );

        return $bailleur;
    }

    private function leve(\Closure $geste): bool
    {
        try {
            $geste();
        } catch (RuntimeException) {
            return true;
        }

        return false;
    }
}
