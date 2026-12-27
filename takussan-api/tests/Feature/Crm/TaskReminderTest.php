<?php

namespace Tests\Feature\Crm;

use App\Jobs\SendTaskDueReminders;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\TaskStatus;
use App\Models\Enums\UserStatus;
use App\Models\NotificationPreference;
use App\Models\Profiles\AgentProfile;
use App\Models\Task;
use App\Models\User;
use App\Notifications\TaskDueReminderNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Log\Events\MessageLogged;
use Illuminate\Support\Facades\App;
use Illuminate\Support\Facades\Context;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use RuntimeException;
use Tests\TestCase;

class TaskReminderTest extends TestCase
{
    use RefreshDatabase;

    public function test_sends_reminder_when_task_due_in_24_hours(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);
        $task = Task::factory()->forCustomer($customer)->create([
            'assigned_to_id' => $user->id,
            'created_by_id' => $user->id,
            'due_at' => now()->addHours(24),
            'status' => TaskStatus::Open,
        ]);

        (new SendTaskDueReminders)->handle();

        Notification::assertSentTo($user, TaskDueReminderNotification::class, function ($n) use ($task) {
            return $n->task->id === $task->id;
        });
    }

    public function test_does_not_send_when_task_is_outside_window(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);
        Task::factory()->forCustomer($customer)->create([
            'assigned_to_id' => $user->id,
            'created_by_id' => $user->id,
            'due_at' => now()->addDays(5),
            'status' => TaskStatus::Open,
        ]);

        (new SendTaskDueReminders)->handle();

        Notification::assertNothingSent();
    }

    public function test_does_not_send_when_task_already_done(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);
        Task::factory()->forCustomer($customer)->create([
            'assigned_to_id' => $user->id,
            'created_by_id' => $user->id,
            'due_at' => now()->addHours(24),
            'status' => TaskStatus::Done,
        ]);

        (new SendTaskDueReminders)->handle();

        Notification::assertNothingSent();
    }

    public function test_idempotent_marker_prevents_duplicate_reminders(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);
        $task = Task::factory()->forCustomer($customer)->create([
            'assigned_to_id' => $user->id,
            'created_by_id' => $user->id,
            'due_at' => now()->addHours(24),
            'status' => TaskStatus::Open,
        ]);

        (new SendTaskDueReminders)->handle();
        Notification::assertSentToTimes($user, TaskDueReminderNotification::class, 1);

        (new SendTaskDueReminders)->handle();
        // Should still only have been sent once.
        Notification::assertSentToTimes($user, TaskDueReminderNotification::class, 1);

        $this->assertNotNull($task->fresh()->metadata[SendTaskDueReminders::META_MARKER] ?? null);
    }

    public function test_does_not_send_when_no_assignee(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);
        Task::factory()->forCustomer($customer)->create([
            'assigned_to_id' => null,
            'created_by_id' => $user->id,
            'due_at' => now()->addHours(24),
            'status' => TaskStatus::Open,
        ]);

        (new SendTaskDueReminders)->handle();

        Notification::assertNothingSent();
    }

    public function test_artisan_command_runs(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);
        Task::factory()->forCustomer($customer)->create([
            'assigned_to_id' => $user->id,
            'created_by_id' => $user->id,
            'due_at' => now()->addHours(24),
            'status' => TaskStatus::Open,
        ]);

        $this->artisan('tasks:send-due-reminders')->assertSuccessful();
        Notification::assertSentTo($user, TaskDueReminderNotification::class);
    }

    /**
     * P126.01 — le rappel ne part qu'à un assigné personnel actif de l'agence du dossier
     * (`isStaffAt`) : un agent suspendu ne peut plus ouvrir la tâche, et ne reçoit rien.
     */
    public function test_does_not_remind_an_assignee_suspended_from_the_agency_of_the_record(): void
    {
        Notification::fake();

        [$agency, $customer] = $this->agencyCustomer();
        $agent = $this->agentOf($agency, AgentProfileStatus::Suspended);
        $this->dueTaskFor($customer, $agent);

        (new SendTaskDueReminders)->handle();

        Notification::assertNothingSent();
    }

    public function test_reminds_an_active_staff_assignee_of_the_agency_of_the_record(): void
    {
        Notification::fake();

        [$agency, $customer] = $this->agencyCustomer();
        $agent = $this->agentOf($agency, AgentProfileStatus::Active);
        $task = $this->dueTaskFor($customer, $agent);

        (new SendTaskDueReminders)->handle();

        Notification::assertSentToTimes($agent, TaskDueReminderNotification::class, 1);
        $this->assertNotNull($task->fresh()->metadata[SendTaskDueReminders::META_MARKER] ?? null);
    }

    public function test_does_not_remind_an_active_agent_of_another_agency(): void
    {
        Notification::fake();

        [, $customer] = $this->agencyCustomer();
        $other = Agency::factory()->create();
        $agent = $this->agentOf($other, AgentProfileStatus::Active);
        $this->dueTaskFor($customer, $agent);

        (new SendTaskDueReminders)->handle();

        Notification::assertNothingSent();
    }

    /** TCK-1350 (P88.04) — un compte bloqué ou supprimé ne reçoit pas de rappel de tâche. */
    public function test_does_not_remind_a_blocked_or_deleted_assignee(): void
    {
        Notification::fake();

        foreach ([UserStatus::Blocked, UserStatus::Deleted] as $status) {
            $user = User::factory()->create(['status' => $status]);
            $customer = Customer::factory()->create(['added_by_id' => $user->id]);
            $this->dueTaskFor($customer, $user);
        }

        (new SendTaskDueReminders)->handle();

        Notification::assertNothingSent();
    }

    /**
     * TCK-1529 (P169.02) — la marque vaut pour l'échéance et l'assigné qu'elle a rappelés : une
     * tâche repoussée et réassignée par `PATCH /api/tasks/{id}` après son rappel est rappelée au
     * nouvel assigné, 24 h avant sa nouvelle échéance.
     */
    public function test_a_postponed_and_reassigned_task_is_reminded_to_the_new_assignee(): void
    {
        Notification::fake();

        [$agency, $customer] = $this->agencyCustomer();
        $first = $this->agentOf($agency, AgentProfileStatus::Active);
        $second = $this->agentOf($agency, AgentProfileStatus::Active);
        $task = $this->dueTaskFor($customer, $first);

        (new SendTaskDueReminders)->handle();
        Notification::assertSentToTimes($first, TaskDueReminderNotification::class, 1);

        Sanctum::actingAs($first);
        $this->patchJson("/api/tasks/{$task->id}", [
            'due_at' => now()->addDays(5)->toIso8601String(),
            'assigned_to_id' => $second->id,
        ])->assertOk();
        $this->assertSame($second->id, $task->fresh()->assigned_to_id);

        $this->travel(4)->days();
        (new SendTaskDueReminders)->handle();

        Notification::assertSentToTimes($second, TaskDueReminderNotification::class, 1);
        Notification::assertSentToTimes($first, TaskDueReminderNotification::class, 1);
    }

    /** TCK-1529 (P169.02) — repoussée seule, la tâche est rappelée de nouveau à son assigné. */
    public function test_a_postponed_task_is_reminded_again_before_its_new_due_date(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);
        $task = $this->dueTaskFor($customer, $user);

        (new SendTaskDueReminders)->handle();

        Sanctum::actingAs($user);
        $this->patchJson("/api/tasks/{$task->id}", ['due_at' => now()->addDays(5)->toIso8601String()])->assertOk();

        $this->travel(4)->days();
        (new SendTaskDueReminders)->handle();

        Notification::assertSentToTimes($user, TaskDueReminderNotification::class, 2);
    }

    /** TCK-1529 (P169.02) — une modification qui ne touche ni l'échéance ni l'assigné garde la marque. */
    public function test_an_edit_that_keeps_due_date_and_assignee_keeps_the_marker(): void
    {
        Notification::fake();

        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);
        $task = $this->dueTaskFor($customer, $user);

        (new SendTaskDueReminders)->handle();

        Sanctum::actingAs($user);
        $this->patchJson("/api/tasks/{$task->id}", ['title' => 'Rappeler le client'])->assertOk();
        (new SendTaskDueReminders)->handle();

        Notification::assertSentToTimes($user, TaskDueReminderNotification::class, 1);
        $this->assertNotNull($task->fresh()->metadata[SendTaskDueReminders::META_MARKER] ?? null);
    }

    /**
     * TCK-3346 (P282.04) — un rappel qui lève (ici au choix du canal) ne coûte que lui : la tâche
     * suivante est rappelée au même passage, la fautive reste sans marque et se rejoue.
     */
    public function test_un_rappel_qui_leve_ne_prive_pas_la_tache_suivante(): void
    {
        Notification::fake();
        [$enPanne, $suivant] = [User::factory()->create(), User::factory()->create()];
        $fautive = $this->dueTaskFor(Customer::factory()->create(['added_by_id' => $enPanne->id]), $enPanne);
        $this->dueTaskFor(Customer::factory()->create(['added_by_id' => $suivant->id]), $suivant);
        // La lecture ne rend que `enabled` : seul le compte en panne garde ses préférences.
        NotificationPreference::query()->where('user_id', '!=', $enPanne->id)->delete();
        $panne = true;
        NotificationPreference::retrieved(function () use (&$panne): void {
            if ($panne) {
                throw new RuntimeException('préférences en panne');
            }
        });
        $tachesSignalees = [];
        Event::listen(MessageLogged::class, function () use (&$tachesSignalees): void {
            $tachesSignalees[] = Context::get('task_id');
        });

        try {
            $this->artisan('tasks:send-due-reminders')->run();
            $this->fail('la commande doit finir en échec');
        } catch (RuntimeException $e) {
            $this->assertSame('préférences en panne', $e->getMessage());
        }

        Notification::assertNotSentTo($enPanne, TaskDueReminderNotification::class);
        Notification::assertSentToTimes($suivant, TaskDueReminderNotification::class, 1);
        $this->assertArrayNotHasKey(SendTaskDueReminders::META_MARKER, $fautive->fresh()->metadata ?? []);
        $this->assertContains($fautive->id, $tachesSignalees);

        $panne = false;
        (new SendTaskDueReminders)->handle();

        Notification::assertSentToTimes($enPanne, TaskDueReminderNotification::class, 1);
        Notification::assertSentToTimes($suivant, TaskDueReminderNotification::class, 1);
    }

    /** Le balayage horaire, de maintenant à l'échéance comprise. */
    private function balayerJusqua(string $fin): void
    {
        while (now()->lte($fin)) {
            (new SendTaskDueReminders)->handle();
            $this->travel(1)->hours();
        }
    }

    /** @param  array<string, mixed>  $data */
    private function creer(User $par, Customer $customer, User $pour, string $echeance): Task
    {
        Sanctum::actingAs($par);
        $id = $this->postJson('/api/tasks', [
            'title' => 'Rappeler Awa', 'taskable_type' => Customer::class, 'taskable_id' => $customer->id,
            'assigned_to_id' => $pour->id, 'due_at' => $echeance,
        ])->assertCreated()->json('data.id');

        return Task::query()->findOrFail($id);
    }

    /** P299.06 (TCK-3543) — confiée après l'heure du rappel de la veille, la tâche ne prévenait jamais son assigné. */
    public function test_a_task_entrusted_for_the_next_morning_is_reminded_once(): void
    {
        Notification::fake();
        $this->travelTo('2027-01-11 15:10:00');
        [$agency, $customer] = $this->agencyCustomer();
        [$auteur, $collegue] = [$this->agentOf($agency, AgentProfileStatus::Active), $this->agentOf($agency, AgentProfileStatus::Active)];
        $this->creer($auteur, $customer, $collegue, '2027-01-12T09:00:00Z');

        $this->travelTo('2027-01-11 16:00:00');
        (new SendTaskDueReminders)->handle();
        Notification::assertSentToTimes($collegue, TaskDueReminderNotification::class, 1);

        $this->balayerJusqua('2027-01-12 12:00:00');
        Notification::assertSentToTimes($collegue, TaskDueReminderNotification::class, 1);
        Notification::assertNotSentTo($auteur, TaskDueReminderNotification::class);
    }

    /** Confiée entre 23 et 24 h avant : le balayage suivant peut tomber après la fenêtre de la veille. */
    public function test_a_task_entrusted_just_before_the_window_closes_is_reminded_once(): void
    {
        Notification::fake();
        $this->travelTo('2027-01-11 09:10:00');
        [$agency, $customer] = $this->agencyCustomer();
        [$auteur, $collegue] = [$this->agentOf($agency, AgentProfileStatus::Active), $this->agentOf($agency, AgentProfileStatus::Active)];
        $this->creer($auteur, $customer, $collegue, '2027-01-12T08:30:00Z');

        $this->travelTo('2027-01-11 10:00:00');
        $this->balayerJusqua('2027-01-12 09:00:00');

        Notification::assertSentToTimes($collegue, TaskDueReminderNotification::class, 1);
    }

    public function test_a_task_reassigned_the_day_before_is_reminded_to_the_new_assignee_only(): void
    {
        Notification::fake();
        $this->travelTo('2027-01-08 10:00:00');
        [$agency, $customer] = $this->agencyCustomer();
        [$ancien, $nouveau] = [$this->agentOf($agency, AgentProfileStatus::Active), $this->agentOf($agency, AgentProfileStatus::Active)];
        $task = $this->creer($ancien, $customer, $ancien, '2027-01-12T09:00:00Z');
        $this->balayerJusqua('2027-01-11 16:00:00');
        Notification::assertSentToTimes($ancien, TaskDueReminderNotification::class, 1);

        Sanctum::actingAs($ancien);
        $this->patchJson("/api/tasks/{$task->id}", ['assigned_to_id' => $nouveau->id])->assertOk();
        $this->balayerJusqua('2027-01-12 12:00:00');

        Notification::assertSentToTimes($nouveau, TaskDueReminderNotification::class, 1);
        Notification::assertSentToTimes($ancien, TaskDueReminderNotification::class, 1);
    }

    /** Créée, prise ou reportée par son assigné à moins de 23 h : il le sait déjà. */
    public function test_a_gesture_of_the_assignee_for_the_next_morning_sends_nothing(): void
    {
        Notification::fake();
        $this->travelTo('2027-01-11 15:10:00');
        [$agency, $customer] = $this->agencyCustomer();
        [$collegue, $moi] = [$this->agentOf($agency, AgentProfileStatus::Active), $this->agentOf($agency, AgentProfileStatus::Active)];
        $this->creer($moi, $customer, $moi, '2027-01-12T09:00:00Z');
        $reportee = $this->creer($collegue, $customer, $moi, '2027-01-11T18:00:00Z');
        $prise = $this->creer($moi, $customer, $collegue, '2027-01-12T09:00:00Z');

        Sanctum::actingAs($moi);
        $this->patchJson("/api/tasks/{$reportee->id}", ['due_at' => '2027-01-12T09:00:00Z'])->assertOk();
        $this->patchJson("/api/tasks/{$prise->id}", ['assigned_to_id' => $moi->id])->assertOk();
        $this->travelTo('2027-01-11 16:00:00');
        $this->balayerJusqua('2027-01-12 12:00:00');

        Notification::assertNothingSent();
    }

    public function test_a_due_date_moved_by_someone_else_is_reminded_and_a_past_one_is_not(): void
    {
        Notification::fake();
        $this->travelTo('2027-01-11 15:10:00');
        [$agency, $customer] = $this->agencyCustomer();
        [$auteur, $collegue] = [$this->agentOf($agency, AgentProfileStatus::Active), $this->agentOf($agency, AgentProfileStatus::Active)];
        $avancee = $this->creer($auteur, $customer, $collegue, '2027-02-01T09:00:00Z');
        $this->creer($auteur, $customer, $collegue, '2027-01-11T15:30:00Z');
        $this->patchJson("/api/tasks/{$avancee->id}", ['due_at' => '2027-01-12T09:00:00Z'])->assertOk();

        $this->travelTo('2027-01-11 16:00:00');
        $this->balayerJusqua('2027-01-12 12:00:00');

        Notification::assertSentToTimes($collegue, TaskDueReminderNotification::class, 1);
        Notification::assertSentTo($collegue, TaskDueReminderNotification::class, fn ($n) => $n->task->id === $avancee->id);
    }

    /** Une tâche due le jour même n'est pas « due demain ». */
    public function test_the_email_says_tomorrow_only_a_day_ahead(): void
    {
        $this->travelTo('2027-01-11 08:00:00');
        $user = User::factory()->create(['timezone' => 'Africa/Dakar']);
        $intro = fn (string $echeance): string => (string) (new TaskDueReminderNotification(
            Task::factory()->create(['title' => 'Rappeler Awa', 'due_at' => $echeance]),
        ))->toMail($user)->introLines[0];

        App::setLocale('fr');
        $this->assertSame('Votre tâche « Rappeler Awa » est due le 11 janvier 2027 17:00.', $intro('2027-01-11 17:00:00'));
        $this->assertStringContainsString('est due demain à', $intro('2027-01-12 08:00:00'));
        App::setLocale('en');
        $this->assertStringStartsWith('Your task "Rappeler Awa" is due on ', $intro('2027-01-11 17:00:00'));
    }

    /** @return array{0: Agency, 1: Customer} */
    private function agencyCustomer(): array
    {
        $agency = Agency::factory()->create();

        return [$agency, Customer::factory()->create(['agency_id' => $agency->id])];
    }

    private function agentOf(Agency $agency, AgentProfileStatus $status): User
    {
        $user = User::factory()->create();
        AgentProfile::factory()->create([
            'user_id' => $user->id,
            'agency_id' => $agency->id,
            'status' => $status,
        ]);

        return $user;
    }

    private function dueTaskFor(Customer $customer, User $assignee): Task
    {
        return Task::factory()->forCustomer($customer)->create([
            'assigned_to_id' => $assignee->id,
            'created_by_id' => $assignee->id,
            'due_at' => now()->addHours(24),
            'status' => TaskStatus::Open,
        ]);
    }
}
