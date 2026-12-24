<?php

namespace Tests\Feature\Tenant;

use App\Console\Commands\RemindTenantOnboarding;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\InventoryStatus;
use App\Models\Enums\InventoryType;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentMethod;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\UserStatus;
use App\Models\Inventory;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\NotificationPreference;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\TenantOnboardingChecklist;
use App\Models\User;
use App\Notifications\AgentTenantInventoryReminderNotification;
use App\Notifications\TenantInventoryReminderNotification;
use App\Services\Model\LeaseService;
use App\Services\Tenant\TenantOnboardingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

/**
 * TCK-266 — Coverage for the tenant onboarding checklist :
 *   - auto-creation on LeaseActivated (with agency flag respected)
 *   - markItem state transitions + completed_at promotion
 *   - inventory-signed → inventory_completed_at via observer
 *   - first lease payment → first_payment_at via observer
 *   - hourly cron J+7 reminders + idempotence
 *   - GET / POST endpoints
 *   - activity log entries
 */
class TenantOnboardingChecklistTest extends TestCase
{
    use RefreshDatabase;

    public function test_activating_a_lease_creates_a_checklist(): void
    {
        Notification::fake();
        [, $lease, $tenantUser] = $this->scaffoldDraftWithTenantUser();

        app(LeaseService::class)->activate($lease);

        $checklist = TenantOnboardingChecklist::query()->where('lease_id', $lease->id)->first();
        $this->assertNotNull($checklist, 'checklist should be created on activation');
        $this->assertSame($tenantUser->id, $checklist->user_id);
        $this->assertNull($checklist->completed_at);
    }

    public function test_creation_is_skipped_when_agency_flag_is_disabled(): void
    {
        Notification::fake();
        $agency = Agency::factory()->create([
            'settings' => ['tenant_onboarding_enabled' => false],
        ]);
        $tenantUser = User::factory()->create();
        $tenant = Customer::factory()->create(['user_id' => $tenantUser->id]);
        $lease = Lease::factory()->create([
            'tenant_id' => $tenant->id,
            'agency_id' => $agency->id,
            'status' => LeaseStatus::Draft,
        ]);

        app(LeaseService::class)->activate($lease);

        $this->assertDatabaseMissing('tenant_onboarding_checklists', ['lease_id' => $lease->id]);
    }

    public function test_creation_logs_activity(): void
    {
        Notification::fake();
        [, $lease] = $this->scaffoldDraftWithTenantUser();

        app(LeaseService::class)->activate($lease);

        $entry = Activity::query()->where('description', 'tenant_checklist_created')->first();
        $this->assertNotNull($entry, 'tenant_checklist_created activity should be logged');
        // TCK-1399 (P139.05) — `event` = le code du journal, lisible et filtrable par l'export.
        $this->assertSame('tenant_checklist_created', $entry->event);
        $this->assertSame($lease->id, (int) ($entry->properties['lease_id'] ?? 0));
    }

    public function test_markitem_sets_the_corresponding_timestamp(): void
    {
        $checklist = $this->makeChecklist();

        $service = app(TenantOnboardingService::class);
        $service->markItem($checklist, TenantOnboardingChecklist::ITEM_WELCOME_SEEN);

        $this->assertNotNull($checklist->fresh()->welcome_seen_at);
        $this->assertNull($checklist->fresh()->completed_at, 'welcome_seen alone does not complete the checklist');
    }

    public function test_completed_at_is_set_when_both_required_items_are_present(): void
    {
        $checklist = $this->makeChecklist();
        $service = app(TenantOnboardingService::class);

        $service->markItem($checklist, TenantOnboardingChecklist::ITEM_INVENTORY_COMPLETED);
        $this->assertNull($checklist->fresh()->completed_at);

        $service->markItem($checklist, TenantOnboardingChecklist::ITEM_FIRST_PAYMENT);

        $fresh = $checklist->fresh();
        $this->assertNotNull($fresh->inventory_completed_at);
        $this->assertNotNull($fresh->first_payment_at);
        $this->assertNotNull($fresh->completed_at, 'completed_at should be set');

        $this->assertNotNull(
            Activity::query()->where('description', 'tenant_checklist_completed')->first(),
            'tenant_checklist_completed activity should be logged',
        );
        // TCK-1399 (P139.05) — `event` = le code du journal, sur chaque case et sur la clôture.
        $this->assertSame(
            ['tenant_checklist_completed'],
            Activity::query()->where('description', 'tenant_checklist_completed')->pluck('event')->all(),
        );
        $this->assertSame(
            ['tenant_checklist_item_completed', 'tenant_checklist_item_completed'],
            Activity::query()->where('description', 'tenant_checklist_item_completed')->pluck('event')->all(),
        );
    }

    public function test_inventory_signed_triggers_inventory_completed(): void
    {
        $checklist = $this->makeChecklist();
        $lease = $checklist->lease;

        $inventory = Inventory::factory()->create([
            'lease_id' => $lease->id,
            'property_id' => $lease->property_id,
            'tenant_id' => $lease->tenant_id,
            'type' => InventoryType::MoveIn,
            'status' => InventoryStatus::PendingSignature,
        ]);

        $inventory->update(['status' => InventoryStatus::Signed, 'signed_at' => now()]);

        $this->assertNotNull($checklist->fresh()->inventory_completed_at);
    }

    public function test_inventory_signed_does_not_flip_for_move_out_type(): void
    {
        $checklist = $this->makeChecklist();
        $lease = $checklist->lease;

        $inventory = Inventory::factory()->create([
            'lease_id' => $lease->id,
            'property_id' => $lease->property_id,
            'tenant_id' => $lease->tenant_id,
            'type' => InventoryType::MoveOut,
            'status' => InventoryStatus::PendingSignature,
        ]);

        $inventory->update(['status' => InventoryStatus::Signed, 'signed_at' => now()]);

        $this->assertNull($checklist->fresh()->inventory_completed_at);
    }

    public function test_first_lease_payment_triggers_first_payment_item(): void
    {
        $checklist = $this->makeChecklist();
        $lease = $checklist->lease;

        // Mass-insert from generateSchedule wouldn't qualify (pending, no
        // payment_method) — but a manually created paid one does.
        LeasePayment::create([
            'lease_id' => $lease->id,
            'reference_number' => 'LPY-T1',
            'payer_id' => $lease->tenant_id,
            'amount' => 250_000,
            'currency' => 'XOF',
            'payment_method' => PaymentMethod::Wave,
            'payment_type' => LeasePaymentType::Rent,
            'period_start' => now()->startOfMonth()->toDateString(),
            'period_end' => now()->endOfMonth()->toDateString(),
            'due_date' => now()->toDateString(),
            'paid_at' => now(),
            'status' => PaymentStatus::Paid,
        ]);

        $this->assertNotNull($checklist->fresh()->first_payment_at);
    }

    public function test_schedule_generated_payments_dont_trigger_first_payment(): void
    {
        $checklist = $this->makeChecklist();
        $lease = $checklist->lease;

        // Pending placeholder, no payment_method, no paid_at → ignored.
        LeasePayment::create([
            'lease_id' => $lease->id,
            'reference_number' => 'LPY-S1',
            'payer_id' => $lease->tenant_id,
            'amount' => 250_000,
            'currency' => 'XOF',
            'payment_type' => LeasePaymentType::Rent,
            'period_start' => now()->startOfMonth()->toDateString(),
            'period_end' => now()->endOfMonth()->toDateString(),
            'due_date' => now()->toDateString(),
            'status' => PaymentStatus::Pending,
        ]);

        $this->assertNull($checklist->fresh()->first_payment_at);
    }

    public function test_marking_payment_paid_via_update_triggers_first_payment(): void
    {
        $checklist = $this->makeChecklist();
        $lease = $checklist->lease;

        $payment = LeasePayment::create([
            'lease_id' => $lease->id,
            'reference_number' => 'LPY-S2',
            'payer_id' => $lease->tenant_id,
            'amount' => 250_000,
            'currency' => 'XOF',
            'payment_type' => LeasePaymentType::Rent,
            'period_start' => now()->startOfMonth()->toDateString(),
            'period_end' => now()->endOfMonth()->toDateString(),
            'due_date' => now()->toDateString(),
            'status' => PaymentStatus::Pending,
        ]);

        $this->assertNull($checklist->fresh()->first_payment_at);

        $payment->update(['status' => PaymentStatus::Paid, 'paid_at' => now()]);

        $this->assertNotNull($checklist->fresh()->first_payment_at);
    }

    public function test_cron_sends_reminders_after_seven_days_and_is_idempotent(): void
    {
        Notification::fake();

        $checklist = $this->makeChecklist();
        // Backdate creation to > 7 days.
        $checklist->forceFill(['created_at' => now()->subDays(8)])->save();

        $tenantUser = $checklist->user;
        $primaryAdmin = User::factory()->create();
        $checklist->lease->agency->update(['primary_admin_id' => $primaryAdmin->id]);

        $this->artisan(RemindTenantOnboarding::class)->assertSuccessful();

        Notification::assertSentTo($tenantUser, TenantInventoryReminderNotification::class);
        Notification::assertSentTo($primaryAdmin, AgentTenantInventoryReminderNotification::class);

        $reminders = $checklist->fresh()->reminders_sent;
        $this->assertCount(1, $reminders);
        $this->assertSame(
            TenantOnboardingChecklist::REMINDER_INVENTORY_D7,
            $reminders[0]['type'] ?? null,
        );

        // Second pass — must not resend.
        Notification::fake();
        $this->artisan(RemindTenantOnboarding::class)->assertSuccessful();
        Notification::assertNothingSent();
    }

    public function test_cron_does_not_remind_recent_checklists(): void
    {
        Notification::fake();

        $checklist = $this->makeChecklist();
        $checklist->forceFill(['created_at' => now()->subDays(2)])->save();

        $this->artisan(RemindTenantOnboarding::class)->assertSuccessful();
        Notification::assertNothingSent();
    }

    /**
     * TCK-3545 (P299.07) — un bail signé cinq semaines avant l'entrée : les sept jours partent de
     * l'entrée, et le seul rappel n'est plus dépensé avant elle.
     */
    public function test_le_rappel_attend_sept_jours_apres_l_entree(): void
    {
        $this->travelTo('2026-12-01 10:00:00');
        $liste = $this->makeChecklist();
        $liste->lease->update(['start_date' => '2027-01-05']);
        Notification::fake();

        foreach (['2026-12-08 11:00:00', '2027-01-04 11:00:00', '2027-01-06 11:00:00', '2027-01-11 23:00:00'] as $jour) {
            $this->travelTo($jour);
            $this->artisan(RemindTenantOnboarding::class)->assertSuccessful();
        }
        Notification::assertNothingSent();

        foreach (['2027-01-12 11:00:00', '2027-01-12 12:00:00', '2027-01-30 11:00:00'] as $jour) {
            $this->travelTo($jour);
            $this->artisan(RemindTenantOnboarding::class)->assertSuccessful();
        }
        Notification::assertSentToTimes($liste->user, TenantInventoryReminderNotification::class, 1);
    }

    /** TCK-3545 — signé après son début : sept jours après la création de la liste, comme avant. */
    public function test_un_bail_signe_apres_son_debut_est_rappele_sept_jours_apres_la_liste(): void
    {
        $this->travelTo('2026-12-10 10:00:00');
        $liste = $this->makeChecklist();
        $liste->lease->update(['start_date' => '2026-12-01']);
        Notification::fake();

        $this->travelTo('2026-12-17 09:00:00');
        $this->artisan(RemindTenantOnboarding::class)->assertSuccessful();
        Notification::assertNothingSent();

        $this->travelTo('2026-12-17 11:00:00');
        $this->artisan(RemindTenantOnboarding::class)->assertSuccessful();
        Notification::assertSentToTimes($liste->user, TenantInventoryReminderNotification::class, 1);
    }

    /**
     * TCK-3348 (P282.06) — l'agent en échec ne coûte que son avis : le locataire n'est pas resservi au
     * passage suivant, la liste suivante est rappelée, et la commande sort en échec.
     */
    public function test_cron_ne_repete_pas_le_rappel_recu_quand_l_agent_echoue(): void
    {
        Notification::fake();
        [$liste, $agent] = $this->listeEnRetardAvecAgent();
        [$suivante] = $this->listeEnRetardAvecAgent();
        $panne = true;
        $this->lesPreferencesLeventPour($panne, $agent);
        $signalees = [];
        Event::listen(MessageLogged::class, function () use (&$signalees): void {
            $signalees[] = Context::get('tenant_onboarding_checklist_id');
        });

        $this->artisan(RemindTenantOnboarding::class)->assertFailed();
        $this->artisan(RemindTenantOnboarding::class)->assertSuccessful();

        Notification::assertSentToTimes($liste->user, TenantInventoryReminderNotification::class, 1);
        Notification::assertSentToTimes($suivante->user, TenantInventoryReminderNotification::class, 1);
        Notification::assertNotSentTo($agent, AgentTenantInventoryReminderNotification::class);
        $this->assertCount(1, $liste->fresh()->reminders_sent);
        $this->assertContains($liste->id, $signalees);
    }

    /** TCK-3348 (P282.06) — le locataire en échec n'empêche pas l'agent d'être prévenu, une seule fois. */
    public function test_cron_previent_l_agent_quand_le_locataire_echoue(): void
    {
        Notification::fake();
        [$liste, $agent] = $this->listeEnRetardAvecAgent();
        $panne = true;
        $this->lesPreferencesLeventPour($panne, $liste->user);

        $this->artisan(RemindTenantOnboarding::class)->assertFailed();
        $this->artisan(RemindTenantOnboarding::class)->assertSuccessful();

        Notification::assertSentToTimes($agent, AgentTenantInventoryReminderNotification::class, 1);
    }

    /** TCK-3348 (P282.06) — aucun envoi abouti : pas de marque, et le passage suivant réessaie. */
    public function test_cron_reessaie_quand_aucun_envoi_n_aboutit(): void
    {
        Notification::fake();
        [$liste, $agent] = $this->listeEnRetardAvecAgent();
        // Un compte bloqué ne lève pas, mais ne reçoit rien : il ne vaut pas un envoi abouti.
        [$bloquee, $agentDeLaBloquee] = $this->listeEnRetardAvecAgent();
        $bloquee->user->forceFill(['status' => UserStatus::Blocked])->save();
        $panne = true;
        $this->lesPreferencesLeventPour($panne, $liste->user, $agent, $agentDeLaBloquee);

        $this->artisan(RemindTenantOnboarding::class)->assertFailed();
        $this->assertEmpty($liste->fresh()->reminders_sent);
        $this->assertEmpty($bloquee->fresh()->reminders_sent);

        $panne = false;
        $this->artisan(RemindTenantOnboarding::class)->assertSuccessful();

        Notification::assertSentToTimes($liste->user, TenantInventoryReminderNotification::class, 1);
        foreach ([$agent, $agentDeLaBloquee] as $prevenu) {
            Notification::assertSentToTimes($prevenu, AgentTenantInventoryReminderNotification::class, 1);
        }
    }

    /** TCK-3348 (P282.06) — une liste dont la marque elle-même échoue n'arrête pas la suivante. */
    public function test_cron_une_liste_en_echec_n_arrete_pas_la_suivante(): void
    {
        Notification::fake();
        [$liste] = $this->listeEnRetardAvecAgent();
        [$suivante] = $this->listeEnRetardAvecAgent();
        TenantOnboardingChecklist::updating(function (TenantOnboardingChecklist $ecrite) use ($liste): void {
            if ($ecrite->id === $liste->id) {
                throw new RuntimeException('écriture en panne');
            }
        });

        $this->artisan(RemindTenantOnboarding::class)->assertFailed();

        $this->assertCount(1, $suivante->fresh()->reminders_sent);
    }

    /** @return array{0: TenantOnboardingChecklist, 1: User} une liste de 8 jours et l'admin principal de l'agence */
    private function listeEnRetardAvecAgent(): array
    {
        $liste = $this->makeChecklist();
        $liste->forceFill(['created_at' => now()->subDays(8)])->save();
        $agent = User::factory()->create();
        $liste->lease->agency->update(['primary_admin_id' => $agent->id]);

        return [$liste, $agent];
    }

    /** Le choix du canal lit les préférences avant la mise en file : c'est là que l'envoi lève. */
    private function lesPreferencesLeventPour(bool &$panne, User ...$comptes): void
    {
        // La lecture ne rend que `enabled` : seuls les comptes en panne gardent leurs préférences.
        NotificationPreference::query()->whereNotIn('user_id', array_map(fn (User $u): int => $u->id, $comptes))->delete();
        NotificationPreference::retrieved(function () use (&$panne): void {
            if ($panne) {
                throw new RuntimeException('préférences en panne');
            }
        });
    }

    public function test_get_endpoint_returns_checklist_for_tenant(): void
    {
        $checklist = $this->makeChecklist();
        $tenantUser = $checklist->user;

        $this->actingAs($tenantUser)
            ->getJson("/api/me/leases/{$checklist->lease_id}/onboarding-checklist")
            ->assertOk()
            ->assertJsonPath('data.id', $checklist->id)
            ->assertJsonPath('data.lease_id', $checklist->lease_id);
    }

    public function test_get_endpoint_forbids_unrelated_user(): void
    {
        $checklist = $this->makeChecklist();
        $other = User::factory()->create();

        $this->actingAs($other)
            ->getJson("/api/me/leases/{$checklist->lease_id}/onboarding-checklist")
            ->assertForbidden();
    }

    public function test_complete_endpoint_marks_documents_acknowledged(): void
    {
        $checklist = $this->makeChecklist();
        $tenantUser = $checklist->user;

        $this->actingAs($tenantUser)
            ->postJson("/api/me/leases/{$checklist->lease_id}/onboarding-checklist/documents_acknowledged/complete")
            ->assertOk()
            ->assertJsonPath('data.id', $checklist->id);

        $this->assertNotNull($checklist->fresh()->documents_acknowledged_at);
    }

    public function test_complete_endpoint_rejects_unknown_item(): void
    {
        $checklist = $this->makeChecklist();
        $tenantUser = $checklist->user;

        // The route constraint allows lowercase + underscore but the
        // controller validates against the canonical list.
        $this->actingAs($tenantUser)
            ->postJson("/api/me/leases/{$checklist->lease_id}/onboarding-checklist/foobar/complete")
            ->assertStatus(422);
    }

    public function test_pending_endpoint_lists_overdue_checklists_for_agency(): void
    {
        $agency = Agency::factory()->create();
        // ⚠ PAS `User::factory()->create(['agency_id' => …])` : ce pont de compat
        // (TCK-142) fabrique un OwnerProfile, et ce test passait donc en éprouvant
        // un BAILLEUR sous le nom de « member » — l'écart corrigé par TCK-378 (revue).
        $member = User::factory()->withAgentProfile($agency)->create();

        $oldChecklist = $this->makeChecklist($agency);
        $oldChecklist->forceFill(['created_at' => now()->subDays(10)])->save();

        $recentChecklist = $this->makeChecklist($agency);
        $recentChecklist->forceFill(['created_at' => now()->subDays(2)])->save();

        $response = $this->actingAs($member)
            ->getJson("/api/agencies/{$agency->id}/tenant-onboarding-pending")
            ->assertOk();

        $ids = collect($response->json('data'))->pluck('id')->all();
        $this->assertContains($oldChecklist->id, $ids);
        $this->assertNotContains($recentChecklist->id, $ids);
    }

    /** TCK-904 (P21.06) — l'enveloppe canonique de TCK-304, et non le paginateur Laravel brut. */
    public function test_pending_endpoint_answers_the_canonical_pagination_envelope(): void
    {
        $agency = Agency::factory()->create();
        $member = User::factory()->withAgentProfile($agency)->create();
        $this->makeChecklist($agency)->forceFill(['created_at' => now()->subDays(10)])->save();

        $json = $this->actingAs($member)
            ->getJson("/api/agencies/{$agency->id}/tenant-onboarding-pending")
            ->assertOk()
            ->json();

        $this->assertSame(['data', 'meta'], array_keys($json));
        $this->assertSame(['total', 'per_page', 'current_page', 'last_page'], array_keys($json['meta']));
        $this->assertSame(1, $json['meta']['total']);
        $this->assertCount(1, $json['data']);
    }

    public function test_pending_endpoint_forbids_unrelated_agency_member(): void
    {
        $agency = Agency::factory()->create();
        $other = User::factory()->create(['agency_id' => Agency::factory()->create()->id]);

        $this->actingAs($other)
            ->getJson("/api/agencies/{$agency->id}/tenant-onboarding-pending")
            ->assertForbidden();
    }

    /**
     * TCK-378 (revue) — le BAILLEUR n'est PAS du personnel d'agence.
     *
     * `/app/leases/onboarding-pending` est un écran de relance INTERNE : le menu
     * (`AppSidebar`) et la garde de page (`assertCanReachAgencyStaffArea`) tiennent le
     * bailleur à l'écart, et la route le déclare depuis TCK-266 (« réservée aux membres de
     * l'agence (agency_admin / agent) et aux super-admins »).
     *
     * L'API, elle, l'admettait : `isOwnerAt()` figurait dans le test d'appartenance, et un
     * `User` porteur d'un simple `OwnerProfile` sur l'agence obtenait 200 avec les lignes de
     * la file. Une garde de RENDU devant une API qui répond 200 ne protège rien — le contenu
     * part sur le réseau, quel que soit l'écran.
     *
     * ⚠ `User::factory()->create(['agency_id' => X])` fabrique un OwnerProfile (pont de
     * compat TCK-142, `User::booted()`), pas un AgentProfile : c'est précisément par là que
     * l'écart était entré, et que l'ancien test le sanctionnait à l'envers.
     */
    public function test_pending_endpoint_forbids_a_plain_owner_of_the_agency(): void
    {
        $agency = Agency::factory()->create();
        $owner = User::factory()->create();
        OwnerProfile::factory()->create([
            'user_id' => $owner->id,
            'agency_id' => $agency->id,
        ]);

        $this->assertTrue($owner->fresh()->isOwnerAt($agency->id), 'the fixture must really be an owner AT this agency');
        $this->assertFalse($owner->fresh()->isAgentAt($agency->id));

        $overdue = $this->makeChecklist($agency);
        $overdue->forceFill(['created_at' => now()->subDays(10)])->save();

        $this->actingAs($owner)
            ->getJson("/api/agencies/{$agency->id}/tenant-onboarding-pending")
            ->assertForbidden();
    }

    /**
     * TCK-3434 (P290.06, ADR-0031 § 1) — un membre de deux agences lit la file de l'espace qu'il a
     * ouvert, et d'aucun autre : la fiche d'un bail de A lui est refusée sous l'espace B.
     */
    #[DataProvider('personnel')]
    public function test_pending_endpoint_suit_l_espace_ouvert(string $type): void
    {
        $agency = Agency::factory()->create();
        $autre = Agency::factory()->create();
        $user = User::factory()->create();
        $ici = $this->profilDe($type, $user, $agency);
        $ailleurs = OwnerProfile::factory()->create(['user_id' => $user->id, 'agency_id' => $autre->id]);
        $overdue = $this->makeChecklist($agency);
        $overdue->forceFill(['created_at' => now()->subDays(10)])->save();
        $url = "/api/agencies/{$agency->id}/tenant-onboarding-pending";

        $this->actingAs($user)->getJson($url, ['X-Profile-Id' => "owner:{$ailleurs->id}"])->assertForbidden();

        $ids = $this->actingAs($user)->getJson($url, ['X-Profile-Id' => "{$type}:{$ici->id}"])->assertOk()->json('data.*.id');
        $this->assertSame([$overdue->id], $ids);
    }

    /** TCK-3434 (P290.06, ADR-0031 § 3) — un profil suspendu ne confère rien. */
    #[DataProvider('personnel')]
    public function test_pending_endpoint_forbids_suspended_staff(string $type): void
    {
        $agency = Agency::factory()->create();
        $user = User::factory()->create();
        $profil = $this->profilDe($type, $user, $agency);
        $url = "/api/agencies/{$agency->id}/tenant-onboarding-pending";

        $this->actingAs($user)->getJson($url)->assertOk();

        $profil->update(['status' => 'suspended']);

        $this->actingAs($user->fresh())->getJson($url)->assertForbidden();
    }

    /** @return array<string, array{string}> */
    public static function personnel(): array
    {
        return ['admin' => ['agency_admin'], 'agent' => ['agent']];
    }

    private function profilDe(string $type, User $user, Agency $agency): AgencyAdminProfile|AgentProfile
    {
        $classe = $type === 'agent' ? AgentProfile::class : AgencyAdminProfile::class;

        return $classe::factory()->create(['user_id' => $user->id, 'agency_id' => $agency->id]);
    }

    /**
     * @return array{0: LeaseService, 1: Lease, 2: User}
     */
    private function scaffoldDraftWithTenantUser(?Agency $agency = null): array
    {
        $agency ??= Agency::factory()->create();
        $tenantUser = User::factory()->create();
        $tenant = Customer::factory()->create(['user_id' => $tenantUser->id]);
        $lease = Lease::factory()->create([
            'tenant_id' => $tenant->id,
            'agency_id' => $agency->id,
            'status' => LeaseStatus::Draft,
        ]);

        return [app(LeaseService::class), $lease->fresh(), $tenantUser];
    }

    private function makeChecklist(?Agency $agency = null): TenantOnboardingChecklist
    {
        $agency ??= Agency::factory()->create();
        $tenantUser = User::factory()->create();
        $tenant = Customer::factory()->create(['user_id' => $tenantUser->id]);
        $lease = Lease::factory()->active()->create([
            'tenant_id' => $tenant->id,
            'agency_id' => $agency->id,
            'start_date' => now()->subMonth(),
        ]);

        return TenantOnboardingChecklist::create([
            'lease_id' => $lease->id,
            'user_id' => $tenantUser->id,
        ])->fresh();
    }
}
