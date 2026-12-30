<?php

namespace Tests\Feature\Services;

use App\Models\Customer;
use App\Models\Enums\InvoiceStatus;
use App\Models\Invoice;
use App\Models\NotificationPreference;
use App\Models\Setting;
use App\Models\User;
use App\Notifications\InvoiceOverdueReminderNotification;
use App\Services\Invoice\OverdueReminderService;
use App\Services\Notifications\PreferenceResolver;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Activitylog\Models\Activity;
use Tests\TestCase;

class OverdueReminderServiceTest extends TestCase
{
    use RefreshDatabase;

    protected OverdueReminderService $service;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->service = app(OverdueReminderService::class);
    }

    public function test_sends_reminder_for_invoice_at_first_offset(): void
    {
        [$user, $invoice] = $this->makeInvoice(daysAgo: 3);

        $sent = $this->service->sendForAgency(null);

        $this->assertSame(1, $sent);
        Notification::assertSentTo($user, InvoiceOverdueReminderNotification::class);
        $this->assertSame(1, (int) $invoice->fresh()->reminders_sent_count);
    }

    public function test_skips_paid_invoice(): void
    {
        [$user, $invoice] = $this->makeInvoice(daysAgo: 3, status: InvoiceStatus::Paid);

        $sent = $this->service->sendForAgency(null);

        $this->assertSame(0, $sent);
        Notification::assertNothingSentTo($user);
        $this->assertSame(0, (int) $invoice->fresh()->reminders_sent_count);
    }

    public function test_idempotent_within_same_day(): void
    {
        [$user, $invoice] = $this->makeInvoice(daysAgo: 3);

        $first = $this->service->sendForAgency(null);
        $second = $this->service->sendForAgency(null);

        $this->assertSame(1, $first);
        $this->assertSame(0, $second);
        Notification::assertSentToTimes($user, InvoiceOverdueReminderNotification::class, 1);
    }

    public function test_does_not_send_at_unlisted_offset(): void
    {
        // TCK-739 — J+11 : 4 jours après le jalon J+7, hors de la fenêtre de rattrapage.
        [$user] = $this->makeInvoice(daysAgo: 11);

        $sent = $this->service->sendForAgency(null);

        $this->assertSame(0, $sent);
        Notification::assertNothingSentTo($user);
    }

    /**
     * TCK-739 (P05.02) — un jalon que le job n'a pas pu envoyer le jour prévu part au passage
     * suivant, jusqu'à 3 jours après, et une seule fois.
     */
    public function test_tck739_un_jalon_manque_part_le_lendemain_une_seule_fois(): void
    {
        [$user, $invoice] = $this->makeInvoice(daysAgo: 4);

        $this->assertSame(1, $this->service->sendForAgency(null));
        $this->travel(1)->days();
        $this->assertSame(0, $this->service->sendForAgency(null));

        Notification::assertSentToTimes($user, InvoiceOverdueReminderNotification::class, 1);
        $this->assertSame(1, (int) $invoice->fresh()->reminders_sent_count);
    }

    /**
     * TCK-739 — les jalons J+3 et J+7 manqués tous deux : J+7 part une fois, au premier passage
     * de sa fenêtre, et pas une seconde le lendemain, alors que le compteur reste sous son rang.
     */
    public function test_tck739_un_jalon_rattrape_ne_repart_pas_le_lendemain(): void
    {
        [$user] = $this->makeInvoice(daysAgo: 8);

        $this->assertSame(1, $this->service->sendForAgency(null));
        foreach ([1, 1] as $jours) {
            $this->travel($jours)->days();
            $this->assertSame(0, $this->service->sendForAgency(null));
        }

        Notification::assertSentToTimes($user, InvoiceOverdueReminderNotification::class, 1);
    }

    /**
     * TCK-739 — au-delà de 3 jours de retard sur le jalon, rien ne part.
     */
    public function test_tck739_au_dela_de_trois_jours_le_jalon_est_perdu(): void
    {
        [$user] = $this->makeInvoice(daysAgo: 3 + 4);
        Setting::query()->create([
            'key' => OverdueReminderService::SETTING_KEY,
            'value' => ['value' => [3]],
            'scope' => 'global',
        ]);

        $this->assertSame(0, $this->service->sendForAgency(null));
        Notification::assertNothingSentTo($user);
    }

    /**
     * TCK-3467 (P283.05) — un jalon se juge sur la date de la dernière relance, jamais sur leur nombre, compté sous une
     * autre liste. Le « cap dur » de TCK-092 est levé, sur décision du porteur.
     */
    public function test_a_reminder_count_from_another_list_does_not_silence_the_invoice(): void
    {
        [$user, $invoice] = $this->makeInvoice(daysAgo: 3);
        $invoice->forceFill(['reminders_sent_count' => 3])->save();

        $this->assertSame(1, $this->service->sendForAgency(null));
        Notification::assertSentToTimes($user, InvoiceOverdueReminderNotification::class, 1);
        $this->assertSame(4, (int) $invoice->fresh()->reminders_sent_count);
    }

    /**
     * TCK-3467 — facture relancée aux jours 3 et 7 sous la liste par défaut, liste changée au jour 8.
     *
     * @param  list<int>|null  $liste  null : liste inchangée
     * @param  list<int>  $attendus
     */
    #[DataProvider('listesChangees')]
    public function test_a_changed_list_sends_one_reminder_per_milestone(?array $liste, array $attendus): void
    {
        $this->travelTo('2026-03-01 09:00:00');
        $this->makeInvoice(daysAgo: 0);
        $relances = [];

        foreach (range(1, 40) as $jour) {
            $this->travelTo(Carbon::parse('2026-03-01 09:00:00')->addDays($jour));
            if ($jour === 8 && $liste !== null) {
                Setting::query()->create([
                    'key' => OverdueReminderService::SETTING_KEY, 'value' => ['value' => $liste], 'scope' => 'global',
                ]);
            }
            // Deux passages par jour : au plus une relance.
            foreach ([1, 2] as $passage) {
                if ($this->service->sendForAgency(null) === 1) {
                    $relances[] = $jour;
                }
            }
        }

        $this->assertSame($attendus, $relances);
    }

    /** @return array<string, array{0: list<int>|null, 1: list<int>}> */
    public static function listesChangees(): array
    {
        return [
            'inchangée' => [null, [3, 7, 15]],
            'réduite à 30' => [[30], [3, 7, 30]],
            'un jalon passé retiré' => [[7, 15], [3, 7, 15]],
            'remplacée' => [[15, 30], [3, 7, 15, 30]],
            'allongée, jalons serrés' => [[3, 5, 7, 8, 9, 15, 30], [3, 7, 8, 9, 15, 30]],
        ];
    }

    public function test_records_activity_log_on_each_reminder(): void
    {
        [, $invoice] = $this->makeInvoice(daysAgo: 7);
        // Bump the count so we are still in the second-offset bucket.
        $invoice->forceFill(['reminders_sent_count' => 1])->save();

        $this->service->sendForAgency(null);

        $log = Activity::query()
            ->where('subject_type', Invoice::class)
            ->where('subject_id', $invoice->id)
            ->where('event', 'invoice_reminder_sent')
            ->firstOrFail();
        $this->assertSame(7, (int) $log->properties['offset_days']);
    }

    public function test_respects_user_email_opt_out_but_still_audits(): void
    {
        [$user, $invoice] = $this->makeInvoice(daysAgo: 3);
        // `UserObserver` already inserted default preference rows for every
        // event/channel combination; flip the relevant ones to opt-out
        // via updateOrCreate to avoid violating the (user, event, channel)
        // unique constraint.
        foreach ([PreferenceResolver::CHANNEL_EMAIL, PreferenceResolver::CHANNEL_PUSH] as $ch) {
            NotificationPreference::query()->updateOrCreate(
                [
                    'user_id' => $user->id,
                    'event_type' => 'invoice_reminder_sent',
                    'channel' => $ch,
                ],
                ['enabled' => false],
            );
        }

        $this->service->sendForAgency(null);

        // The email opt-out only filters out the `mail` channel — the
        // notification still fires for the `database` channel (in-app
        // is locked on globally) so the audit trail is preserved.
        Notification::assertSentTo(
            $user,
            InvoiceOverdueReminderNotification::class,
            function (InvoiceOverdueReminderNotification $n, array $channels) {
                $this->assertNotContains('mail', $channels);
                $this->assertContains('database', $channels);

                return true;
            }
        );
        $this->assertSame(1, (int) $invoice->fresh()->reminders_sent_count);
    }

    public function test_promotes_sent_to_overdue_on_first_reminder(): void
    {
        [, $invoice] = $this->makeInvoice(daysAgo: 3, status: InvoiceStatus::Sent);

        $this->service->sendForAgency(null);

        $invoice = $invoice->fresh();
        $this->assertSame(1, (int) $invoice->reminders_sent_count);
        $this->assertSame(InvoiceStatus::Overdue, $invoice->status);
    }

    public function test_uses_setting_for_custom_offsets(): void
    {
        Setting::query()->create([
            'key' => OverdueReminderService::SETTING_KEY,
            'value' => ['value' => [5, 10]],
            'scope' => 'global',
        ]);
        // Day 3 is no longer an offset — should not fire.
        [$user] = $this->makeInvoice(daysAgo: 3);
        $sent = $this->service->sendForAgency(null);
        $this->assertSame(0, $sent);
        Notification::assertNothingSentTo($user);

        // Day 5 should fire.
        [$user2] = $this->makeInvoice(daysAgo: 5);
        $sent = $this->service->sendForAgency(null);
        $this->assertSame(1, $sent);
        Notification::assertSentTo($user2, InvoiceOverdueReminderNotification::class);
    }

    public function test_audits_attempt_when_recipient_has_no_user_account(): void
    {
        $customer = Customer::factory()->create(['user_id' => null]);
        $invoice = Invoice::factory()->sent()->create([
            'customer_id' => $customer->id,
            'due_date' => now()->subDays(3)->toDateString(),
        ]);

        $sent = $this->service->sendForAgency(null);

        // No deliverable target → 0 reminders sent, but the row is
        // stamped and the activity log records the audit-only attempt.
        $this->assertSame(0, $sent);
        $this->assertSame(1, (int) $invoice->fresh()->reminders_sent_count);
        $log = Activity::query()
            ->where('event', 'invoice_reminder_sent')
            ->where('subject_id', $invoice->id)
            ->first();
        $this->assertNotNull($log);
        $this->assertSame('audit_only', $log->properties['channel']);
    }

    /**
     * @return array{0: User, 1: Invoice}
     */
    private function makeInvoice(int $daysAgo, ?InvoiceStatus $status = null): array
    {
        $user = User::factory()->create();
        $customer = Customer::factory()->create(['user_id' => $user->id]);
        $factory = Invoice::factory();
        $factory = match ($status) {
            InvoiceStatus::Paid => $factory->paid(),
            InvoiceStatus::Sent => $factory->sent(),
            default => $factory->sent(),
        };
        $invoice = $factory->create([
            'customer_id' => $customer->id,
            'due_date' => now()->subDays($daysAgo)->toDateString(),
        ]);

        return [$user, $invoice];
    }
}
