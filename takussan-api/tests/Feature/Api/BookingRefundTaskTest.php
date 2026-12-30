<?php

namespace Tests\Feature\Api;

use App\Jobs\Booking\ExpirePendingBookingsJob;
use App\Jobs\ExpireBookings;
use App\Models\Booking;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CollaboratorRole;
use App\Models\Enums\PaymentStatus;
use App\Models\Enums\TaskPriority;
use App\Models\Enums\TaskStatus;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\Task;
use App\Models\User;
use App\Services\Booking\BookingExpirationService;
use App\Services\Booking\BookingRefundTaskService;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\BuildsBookingStakeholders;
use Tests\Concerns\DesignatesPropertyCollaborators;
use Tests\TestCase;

/**
 * TCK-596 (AC3, AC5) — un acompte `paid` sur une réservation fermée sans avoir eu lieu devient
 * UNE tâche « remboursement à traiter », par chacun des cinq chemins de fermeture : annulation,
 * refus, échéance propre, seuil de l'agence, `expire-now`. Le dernier remboursement la clôt.
 */
class BookingRefundTaskTest extends TestCase
{
    use BuildsBookingStakeholders, DesignatesPropertyCollaborators, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->buildStakeholders();
    }

    /** @return Collection<int, Task> */
    private function refundTasks(Booking $booking)
    {
        return Task::query()
            ->where('taskable_type', $booking->getMorphClass())
            ->where('taskable_id', $booking->id)
            ->where('metadata->kind', 'booking_refund')
            ->get();
    }

    private function assertOneOpenTask(Booking $booking, User $assignee): Task
    {
        $tasks = $this->refundTasks($booking);
        $this->assertCount(1, $tasks);
        $task = $tasks->first();
        $this->assertSame($assignee->id, $task->assigned_to_id);
        $this->assertSame(TaskStatus::Open, $task->status);
        $this->assertSame(TaskPriority::High, $task->priority);

        return $task;
    }

    public function test_cancellation_with_a_paid_deposit_opens_one_task_assigned_to_the_property_agent(): void
    {
        $booking = $this->bookingOfClient();
        $payment = $this->paidDeposit($booking);
        Sanctum::actingAs($this->client);

        $this->postJson("/api/bookings/{$booking->id}/cancel")->assertOk();

        $task = $this->assertOneOpenTask($booking, $this->agent);
        $this->assertSame([$payment->id], $task->metadata['booking_payment_ids']);
        // TCK-3006 — la tâche est interne : le client qui annule n'en est pas le créateur, sinon il la lirait.
        $this->assertNull($task->created_by_id);
    }

    /**
     * TCK-1301 (P115.01) — un séjour commencé ne s'annule plus : l'annulation d'une réservation
     * `confirmed` au séjour fini rendait 200 et ouvrait une tâche de remboursement de l'acompte.
     */
    public function test_a_confirmed_booking_whose_stay_is_over_does_not_cancel_nor_open_a_refund_task(): void
    {
        $booking = $this->bookingOfClient([
            'status' => BookingStatus::Confirmed,
            'start_date' => now()->subDays(10)->toDateString(),
            'end_date' => now()->subDays(3)->toDateString(),
        ]);
        $this->paidDeposit($booking);
        Sanctum::actingAs($this->client);

        $this->postJson("/api/bookings/{$booking->id}/cancel")
            ->assertStatus(422)
            ->assertJsonPath('code', 'booking.cannot_cancel');

        $this->assertSame(BookingStatus::Confirmed, $booking->fresh()->status);
        $this->assertCount(0, $this->refundTasks($booking));
    }

    public function test_a_confirmed_booking_whose_stay_has_started_today_does_not_cancel_even_by_the_agent(): void
    {
        $booking = $this->bookingOfClient([
            'status' => BookingStatus::Confirmed,
            'start_date' => now()->toDateString(),
            'end_date' => now()->addDays(3)->toDateString(),
        ]);
        Sanctum::actingAs($this->agent);

        $this->postJson("/api/bookings/{$booking->id}/cancel")
            ->assertStatus(422)
            ->assertJsonPath('code', 'booking.cannot_cancel');
    }

    public function test_a_confirmed_booking_starting_tomorrow_still_cancels(): void
    {
        $booking = $this->bookingOfClient([
            'status' => BookingStatus::Confirmed,
            'start_date' => now()->addDay()->toDateString(),
            'end_date' => now()->addDays(3)->toDateString(),
        ]);
        Sanctum::actingAs($this->client);

        $this->postJson("/api/bookings/{$booking->id}/cancel")->assertOk();
        $this->assertSame(BookingStatus::Cancelled, $booking->fresh()->status);
    }

    public function test_rejection_with_a_paid_deposit_opens_one_task(): void
    {
        $booking = $this->bookingOfClient();
        $this->paidDeposit($booking);
        Sanctum::actingAs($this->landlord);

        $this->postJson("/api/bookings/{$booking->id}/reject", ['reason_code' => 'property_unavailable'])->assertOk();

        $this->assertOneOpenTask($booking, $this->agent);
    }

    public function test_expiry_at_its_own_deadline_opens_one_task(): void
    {
        $booking = $this->bookingOfClient(['expires_at' => now()->subHour()]);
        $this->paidDeposit($booking);

        (new ExpireBookings)->handle();

        $this->assertSame(BookingStatus::Expired, $booking->fresh()->status);
        $this->assertOneOpenTask($booking, $this->agent);
    }

    public function test_expiry_at_the_agency_threshold_opens_one_task(): void
    {
        $booking = $this->bookingOfClient(['expires_at' => now()->addDays(5)]);
        Booking::query()->whereKey($booking->id)->update(['created_at' => now()->subHours(72)]);
        $this->paidDeposit($booking);

        (new ExpirePendingBookingsJob)->handle(app(BookingExpirationService::class));

        $this->assertSame(BookingStatus::Expired, $booking->fresh()->status);
        $this->assertOneOpenTask($booking, $this->agent);
    }

    public function test_expire_now_opens_one_task(): void
    {
        $booking = $this->bookingOfClient();
        $this->paidDeposit($booking);
        $admin = $this->agencyAdmin($this->agency);
        Sanctum::actingAs($admin);

        $this->postJson("/api/bookings/{$booking->id}/expire-now")->assertOk();

        $task = $this->assertOneOpenTask($booking, $this->agent);
        $this->assertSame($admin->id, $task->created_by_id);
    }

    public function test_without_a_paid_payment_no_task_is_opened(): void
    {
        $booking = $this->bookingOfClient();
        $this->paidDeposit($booking, status: PaymentStatus::Pending);
        Sanctum::actingAs($this->client);

        $this->postJson("/api/bookings/{$booking->id}/cancel")->assertOk();

        $this->assertCount(0, $this->refundTasks($booking));
    }

    public function test_opening_twice_never_creates_a_second_task(): void
    {
        $booking = $this->bookingOfClient(['status' => BookingStatus::Cancelled]);
        $this->paidDeposit($booking);
        $service = app(BookingRefundTaskService::class);

        $first = $service->openFor($booking);
        $second = $service->openFor($booking);

        $this->assertSame($first->id, $second->id);
        $this->assertCount(1, $this->refundTasks($booking));
    }

    public function test_the_last_refund_closes_the_task_and_refund_status_follows(): void
    {
        $booking = $this->bookingOfClient();
        $first = $this->paidDeposit($booking, 6_000);
        $second = $this->paidDeposit($booking, 4_000);
        Sanctum::actingAs($this->client);
        $this->postJson("/api/bookings/{$booking->id}/cancel")->assertOk();
        $detail = $this->getJson("/api/bookings/{$booking->id}")->assertOk()
            ->assertJsonPath('data.refund_status', 'pending');
        // La relation `payments` n'a pas d'ordre : on cherche l'acompte par son id, jamais par son rang.
        $this->assertSame('paid', collect($detail->json('data.booking_payments'))->firstWhere('id', $first->id)['status'] ?? null);

        Sanctum::actingAs($this->landlord);
        $this->postJson("/api/booking-payments/{$first->id}/refund", ['refund_amount' => 6_000, 'returned_by' => 'agency'])->assertOk();
        $this->assertSame(TaskStatus::Open, $this->refundTasks($booking)->first()->status);

        $this->postJson("/api/booking-payments/{$second->id}/refund", ['refund_amount' => 4_000, 'returned_by' => 'agency'])->assertOk();
        $task = $this->refundTasks($booking)->first();
        $this->assertSame(TaskStatus::Done, $task->status);
        $this->assertNotNull($task->completed_at);

        Sanctum::actingAs($this->client);
        $this->getJson("/api/bookings/{$booking->id}")->assertOk()->assertJsonPath('data.refund_status', 'refunded');
    }

    public function test_refund_status_is_null_while_the_booking_is_still_open(): void
    {
        $booking = $this->bookingOfClient();
        $this->paidDeposit($booking);
        Sanctum::actingAs($this->client);

        $this->getJson("/api/bookings/{$booking->id}")->assertOk()->assertJsonPath('data.refund_status', null);
    }

    /** Assignation : auteur du personnel, puis `manager` avant `agent`, puis admin, puis bailleur. */
    public function test_assignment_order(): void
    {
        $service = app(BookingRefundTaskService::class);

        $staffAuthor = $this->agencyAgent($this->agency);
        $this->assertSame($staffAuthor->id, $service->assigneeFor($this->bookingOfClient(['created_by_id' => $staffAuthor->id]))->id);

        $manager = $this->agencyAgent($this->agency);
        $this->collaborate($manager, CollaboratorRole::Manager);
        $this->assertSame($manager->id, $service->assigneeFor($this->bookingOfClient())->id);

        PropertyCollaborator::query()->where('property_id', $this->property->id)->delete();
        $admin = $this->agencyAdmin($this->agency);
        $this->assertSame($admin->id, $service->assigneeFor($this->bookingOfClient())->id);

        $host = User::factory()->create();
        $this->property = Property::factory()->published()->create(['user_id' => $host->id]);
        $this->assertSame($host->id, $service->assigneeFor($this->bookingOfClient(['agency_id' => null]))->id);
    }

    /**
     * TCK-4033 (P341.07, décision du porteur) — la tâche revient à l'agent désigné par la route avant l'administrateur ;
     * parti ou suspendu, ou simple `viewer` ou `co_owner`, il ne la reçoit pas.
     */
    public function test_the_refund_task_goes_to_the_agent_designated_through_the_route(): void
    {
        $this->property->collaborators()->delete();
        $admin = $this->agencyAdmin($this->agency);
        $aQui = fn (): int => app(BookingRefundTaskService::class)->assigneeFor($this->bookingOfClient())->id;
        $coOwner = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $coOwner->id, 'agency_id' => $this->agency->id]);
        $this->parLaRoute($this->property, $coOwner, CollaboratorRole::CoOwner);
        $this->parLaRoute($this->property, $this->agencyAgent($this->agency), CollaboratorRole::Viewer);
        $this->assertSame($admin->id, $aQui());

        $designe = $this->agencyAgent($this->agency);
        $this->parLaRoute($this->property, $designe);
        $this->assertSame($designe->id, $aQui());

        AgentProfile::query()->where('user_id', $designe->id)->update(['status' => 'suspended']);
        $this->assertSame($admin->id, $aQui());
        AgentProfile::query()->where('user_id', $designe->id)->delete();
        $this->assertSame($admin->id, $aQui());
    }

    /**
     * TCK-3006 — la tâche est interne (acomptes et reversements du bailleur) : le client qui annule
     * une réservation chez un particulier n'en est pas le créateur, donc ne la lit ni ne la coche, en fiche
     * comme en liste. L'hôte, assigné, la garde.
     */
    public function test_the_client_who_closes_is_not_the_creator_and_cannot_read_nor_patch_the_task(): void
    {
        $hote = User::factory()->hoteIndividuel()->create();
        $bien = Property::factory()->deLHote($hote)->create();
        $booking = $this->bookingOfClient(['property_id' => $bien->id, 'agency_id' => $bien->agency_id]);
        $this->paidDeposit($booking);

        $task = app(BookingRefundTaskService::class)->openFor($booking, $this->client->id);

        $this->assertNull($task->created_by_id);
        Sanctum::actingAs($this->client);
        $this->getJson("/api/tasks/{$task->id}")->assertForbidden();
        $this->patchJson("/api/tasks/{$task->id}", ['status' => 'done'])->assertForbidden();
        $this->assertNotContains($task->id, $this->getJson('/api/tasks?per_page=100')->assertOk()->json('data.*.id'));
        Sanctum::actingAs($hote);
        $this->getJson("/api/tasks/{$task->id}")->assertOk();
    }

    /** TCK-3006 — seul le client est retiré : le personnel qui ferme reste le créateur. */
    public function test_the_staff_who_closes_stays_the_creator(): void
    {
        $booking = $this->bookingOfClient();
        $this->paidDeposit($booking);

        $task = app(BookingRefundTaskService::class)->openFor($booking, $this->agent->id);

        $this->assertSame($this->agent->id, (int) $task->created_by_id);
    }

    /** TCK-3006 — la reprise retire le client des tâches déjà écrites ; les autres ne bougent pas. */
    public function test_the_data_fix_removes_the_client_from_refund_tasks_already_written(): void
    {
        $booking = $this->bookingOfClient();
        $rattachement = ['taskable_type' => $booking->getMorphClass(), 'taskable_id' => $booking->id];
        $remboursement = ['metadata' => ['kind' => BookingRefundTaskService::KIND]];
        $duClient = Task::factory()->create($rattachement + $remboursement + ['created_by_id' => $this->client->id]);
        $duPersonnel = Task::factory()->create($rattachement + $remboursement + ['created_by_id' => $this->agent->id]);
        $ordinaire = Task::factory()->create($rattachement + ['created_by_id' => $this->client->id]);

        (require base_path('database/migrations/2026_11_28_120100_la_tache_de_remboursement_n_a_pas_le_client_pour_createur.php'))->up();

        $this->assertNull($duClient->fresh()->created_by_id);
        $this->assertSame($this->agent->id, (int) $duPersonnel->fresh()->created_by_id);
        $this->assertSame($this->client->id, (int) $ordinaire->fresh()->created_by_id);
    }
}
