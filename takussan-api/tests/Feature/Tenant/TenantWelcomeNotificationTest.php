<?php

namespace Tests\Feature\Tenant;

use App\Events\Lease\LeaseActivated;
use App\Listeners\Lease\SendTenantWelcomeNotification;
use App\Models\Activity as JournalActivite;
use App\Models\Customer;
use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use App\Models\TenantOnboardingChecklist;
use App\Models\User;
use App\Notifications\TenantWelcomeNotification;
use App\Services\Model\LeaseService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

/**
 * TCK-265 — Coverage for the welcome notification chain:
 *   activate() → LeaseActivated → SendTenantWelcomeNotification
 *     → TenantWelcomeNotification + activity log + tenant_welcomed_at stamp.
 */
class TenantWelcomeNotificationTest extends TestCase
{
    use RefreshDatabase;

    public function test_activating_a_lease_dispatches_the_event(): void
    {
        Event::fake([LeaseActivated::class]);

        [$service, $lease] = $this->scaffoldDraft();
        $service->activate($lease);

        Event::assertDispatched(LeaseActivated::class, function (LeaseActivated $event) use ($lease) {
            return $event->lease->id === $lease->id;
        });
    }

    public function test_listener_sends_welcome_notification_to_tenant_user(): void
    {
        Notification::fake();
        [, $lease, $tenantUser] = $this->scaffoldDraftWithTenantUser();

        (new SendTenantWelcomeNotification)->handle(new LeaseActivated($lease));

        Notification::assertSentTo($tenantUser, TenantWelcomeNotification::class);

        $fresh = $lease->fresh();
        $this->assertNotNull($fresh->tenant_welcomed_at, 'tenant_welcomed_at should be stamped');
    }

    public function test_listener_is_idempotent_when_tenant_welcomed_at_is_set(): void
    {
        Notification::fake();
        [, $lease, $tenantUser] = $this->scaffoldDraftWithTenantUser();

        // First pass — sends the notification.
        (new SendTenantWelcomeNotification)->handle(new LeaseActivated($lease->fresh()));
        Notification::assertSentTo($tenantUser, TenantWelcomeNotification::class);

        // Second pass — must be a no-op even though the event fires again
        // (e.g. lease re-activated after a manual ops bounce).
        Notification::fake();
        (new SendTenantWelcomeNotification)->handle(new LeaseActivated($lease->fresh()));
        Notification::assertNothingSent();
    }

    /**
     * TCK-1394 (P142.06) — l'écouteur est en file : s'il lève après l'envoi (ici, le journal),
     * le worker le rejoue. La marque posée avant l'envoi fait du second passage un no-op : une
     * seule bienvenue, au prix d'une bienvenue perdue si l'envoi lui-même échoue.
     */
    public function test_un_ecouteur_rejoue_apres_l_envoi_n_envoie_pas_une_seconde_bienvenue(): void
    {
        Notification::fake();
        [, $lease, $tenantUser] = $this->scaffoldDraftWithTenantUser();
        $leve = true;
        JournalActivite::creating(function (JournalActivite $activity) use (&$leve): void {
            if ($leve && $activity->description === 'tenant_welcomed') {
                $leve = false;
                throw new RuntimeException('journal indisponible');
            }
        });

        try {
            (new SendTenantWelcomeNotification)->handle(new LeaseActivated($lease->fresh()));
            $this->fail('le premier passage devait lever');
        } catch (RuntimeException $e) {
            $this->assertSame('journal indisponible', $e->getMessage());
        }
        (new SendTenantWelcomeNotification)->handle(new LeaseActivated($lease->fresh()));

        Notification::assertSentToTimes($tenantUser, TenantWelcomeNotification::class, 1);
        $this->assertNotNull($lease->fresh()->tenant_welcomed_at);
    }

    public function test_listener_logs_activity_with_lease_id(): void
    {
        Notification::fake();
        [, $lease, $tenantUser] = $this->scaffoldDraftWithTenantUser();

        (new SendTenantWelcomeNotification)->handle(new LeaseActivated($lease));

        $entry = Activity::query()
            ->where('description', 'tenant_welcomed')
            ->latest('id')
            ->first();

        $this->assertNotNull($entry, 'an activity log entry should be created');
        $this->assertSame($tenantUser->id, $entry->causer_id);
        $this->assertSame(Lease::class, $entry->subject_type);
        $this->assertSame($lease->id, (int) $entry->subject_id);
        $this->assertSame($lease->id, (int) ($entry->properties['lease_id'] ?? 0));
        // TCK-1399 (P139.05) — `event` = le code du journal, lisible et filtrable par l'export.
        $this->assertSame('tenant_welcomed', $entry->event);
    }

    public function test_listener_no_ops_when_tenant_has_no_user_account_yet(): void
    {
        Notification::fake();

        $tenant = Customer::factory()->create(['user_id' => null]);
        $lease = Lease::factory()->active()->create([
            'tenant_id' => $tenant->id,
            'tenant_welcomed_at' => null,
        ]);

        (new SendTenantWelcomeNotification)->handle(new LeaseActivated($lease));

        Notification::assertNothingSent();
        // TCK-1002 (P48.02) — rien n'est parti : le tampon ne se pose pas, et un compte rattaché
        // plus tard reçoit la bienvenue à la prochaine activation.
        $this->assertNull($lease->fresh()->tenant_welcomed_at);
    }

    /** P324.09 (ADR-0152 § 7, TCK-3766) — `jours` entre l'entrée et la signature, dernier mois déclaré réglé, déjà en place. */
    public static function entrees(): array
    {
        return [
            'bail de six mois, sans mois réglé' => ['2026-06-01', null, true],
            'six semaines, réglées jusqu’en novembre' => ['2026-10-29', '2026-11-01', true],
            'dix jours, novembre réglé' => ['2026-11-30', '2026-11-01', true],
            'dix jours, mois en cours réglé à l’entrée' => ['2026-12-01', '2026-12-01', false],
            'trente et un jours' => ['2026-11-09', null, true],
            'trente jours' => ['2026-11-10', null, false],
            'trois jours' => ['2026-12-07', null, false],
            'signé avant l’entrée' => ['2027-01-01', null, false],
        ];
    }

    #[DataProvider('entrees')]
    public function test_un_locataire_deja_en_place_n_a_ni_bienvenue_ni_liste_d_entree(string $debut, ?string $regleJusqua, bool $dejaEnPlace): void
    {
        Notification::fake();
        $this->travelTo('2026-12-10 10:00:00');
        [, $lease, $tenantUser] = $this->scaffoldDraftWithTenantUser();
        $lease->forceFill(['start_date' => $debut, 'end_date' => '2028-01-01', 'rent_settled_until' => $regleJusqua])->save();

        event(new LeaseActivated($lease->fresh()));

        $this->assertSame($dejaEnPlace ? 0 : 1, TenantOnboardingChecklist::query()->where('lease_id', $lease->id)->count());
        $titre = $dejaEnPlace
            ? "Votre bail {$lease->reference_number} est actif"
            : "Bienvenue chez vous — bail {$lease->reference_number}";
        Notification::assertSentTo($tenantUser, TenantWelcomeNotification::class, function (TenantWelcomeNotification $avis) use ($tenantUser, $titre, $lease): bool {
            app()->setLocale('fr');
            $this->assertSame($titre, $avis->toMail($tenantUser)->subject);
            $this->assertSame([$titre, "Votre bail {$lease->reference_number} est désormais actif."], [$avis->toArray($tenantUser)['title'], $avis->toArray($tenantUser)['body']]);

            return true;
        });

        // La fenêtre de bienvenue lit la même règle, sur la liste bornée qu'elle demande.
        $this->actingAs($tenantUser, 'sanctum')
            ->getJson('/api/leases?fields[leases]=id,reference_number,start_date,signed_at,rent_settled_until&filter[status]=active')
            ->assertOk()->assertJsonPath('data.0.id', $lease->id)->assertJsonPath('data.0.tenant_already_housed', $dejaEnPlace);
        $this->getJson('/api/leases?fields[leases]=id,reference_number')->assertOk()->assertJsonMissingPath('data.0.tenant_already_housed');
    }

    /**
     * @return array{0: LeaseService, 1: Lease}
     */
    private function scaffoldDraft(): array
    {
        $tenantUser = User::factory()->create();
        $tenant = Customer::factory()->create(['user_id' => $tenantUser->id]);
        $lease = Lease::factory()->create([
            'tenant_id' => $tenant->id,
            'status' => LeaseStatus::Draft,
        ]);

        return [app(LeaseService::class), $lease->fresh()];
    }

    /**
     * @return array{0: LeaseService, 1: Lease, 2: User}
     */
    private function scaffoldDraftWithTenantUser(): array
    {
        $tenantUser = User::factory()->create();
        $tenant = Customer::factory()->create(['user_id' => $tenantUser->id]);
        $lease = Lease::factory()->active()->create([
            'tenant_id' => $tenant->id,
            'tenant_welcomed_at' => null,
        ]);

        return [app(LeaseService::class), $lease->fresh(), $tenantUser];
    }
}
