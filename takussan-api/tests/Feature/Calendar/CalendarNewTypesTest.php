<?php

namespace Tests\Feature\Calendar;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\Setting;
use App\Models\Task;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\ApiTestCase;

/**
 * TCK-591 — tâches, échéances de bail et interventions dans l'agenda (AC8, AC9, AC27 côté API).
 */
class CalendarNewTypesTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private User $agent;

    private Property $property;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->agent = User::factory()->create();
        $this->materializeRoleProfile($this->agent, 'agent', $this->agency);
        $this->property = Property::factory()->create(['agency_id' => $this->agency->id, 'title' => 'Villa Ngor']);
    }

    private function uri(array $types, bool $mine = false, int $days = 30): string
    {
        $query = collect($types)->map(fn ($t) => 'types[]='.$t)->implode('&');

        return '/api/calendar?start_date='.now()->toDateString()
            .'&end_date='.now()->addDays($days)->toDateString()
            .'&'.$query.($mine ? '&mine=1' : '');
    }

    /** AC8 */
    public function test_tasks_lease_events_and_maintenance_for_an_agent(): void
    {
        $customer = Customer::factory()->create(['agency_id' => $this->agency->id, 'added_by_id' => $this->agent->id]);
        $mine = Task::factory()->forCustomer($customer)->create([
            'created_by_id' => $this->agent->id,
            'assigned_to_id' => $this->agent->id,
            'due_at' => now()->addDays(3),
        ]);
        // La tâche d'un collègue n'est pas la mienne.
        $colleague = User::factory()->create();
        $this->materializeRoleProfile($colleague, 'agent', $this->agency);
        Task::factory()->forCustomer($customer)->create([
            'created_by_id' => $colleague->id,
            'assigned_to_id' => $colleague->id,
            'due_at' => now()->addDays(3),
        ]);

        $lease = Lease::factory()->create([
            'property_id' => $this->property->id,
            'agency_id' => $this->agency->id,
            'status' => LeaseStatus::Active,
            'start_date' => now()->subYear()->toDateString(),
            'end_date' => now()->addDays(10)->toDateString(),
        ]);
        // Hors fenêtre : pas de fin dans les 30 jours.
        Lease::factory()->create([
            'property_id' => $this->property->id,
            'agency_id' => $this->agency->id,
            'status' => LeaseStatus::Active,
            'end_date' => now()->addYear()->toDateString(),
        ]);

        $maintenance = MaintenanceRequest::factory()->create([
            'property_id' => $this->property->id,
            'assigned_to' => $this->agent->id,
            'status' => MaintenanceStatus::Assigned,
            'scheduled_at' => now()->addDays(4),
        ]);

        $events = collect($this->actingAsApi($this->agent)
            ->apiGet($this->uri(['task', 'lease_event', 'maintenance'], mine: true))
            ->assertOk()
            ->json('data'));

        $this->assertSame(
            ["lease_event-{$lease->id}-end", "maintenance-{$maintenance->id}", "task-{$mine->id}"],
            $events->pluck('key')->sort()->values()->all(),
        );
        $this->assertSame('Villa Ngor', $events->firstWhere('type', 'maintenance')['title']);
    }

    /**
     * TCK-3949 (P341.06) — l'évènement « Renouvellement » naît du bail de renouvellement, au premier jour de
     * celui-ci. Il se lisait sur `leases.renewal_date`, qu'aucune route n'écrit.
     */
    #[TestWith([false, 'active'])]
    #[TestWith([true, 'pending_signature'])]
    public function test_a_lease_renewed_through_the_route_gives_the_renewal_event(bool $signature, string $statut): void
    {
        Setting::query()->create(['key' => 'lease.require_signature', 'value' => $signature]);
        $admin = User::factory()->create();
        $this->materializeRoleProfile($admin, 'agency_admin', $this->agency);
        $lease = Lease::factory()->active()->create([
            'property_id' => $this->property->id,
            'agency_id' => $this->agency->id,
            'start_date' => now()->subYear()->toDateString(),
            'end_date' => now()->addDays(10)->toDateString(),
        ]);
        $avant = $this->actingAsApi($admin)->apiGet($this->uri(['lease_event']))->assertOk()->json('data');
        $this->assertSame(["lease_event-{$lease->id}-end"], array_column($avant, 'key'), 'sans parent, aucun renouvellement');

        $enfant = $this->actingAsApi($admin)->apiPost("/api/leases/{$lease->id}/renew", [
            'start_date' => now()->addDays(11)->toDateString(),
            'end_date' => now()->addDays(375)->toDateString(),
        ])->assertCreated()->assertJsonPath('data.status', $statut)->json('data.id');

        $evenement = collect($this->actingAsApi($admin)->apiGet($this->uri(['lease_event']))->assertOk()->json('data'))
            ->sole('kind', 'renewal');
        $this->assertSame("lease_event-{$enfant}-renewal", $evenement['key']);
        $this->assertSame($enfant, $evenement['id']);
        $this->assertSame("/app/leases/{$enfant}", $evenement['resource_url']);
        $this->assertSame(now()->addDays(11)->startOfDay()->toDateTimeString(), $evenement['start']);
        $this->assertSame('Villa Ngor', $evenement['title']);
    }

    public function test_a_window_of_more_than_186_days_is_refused(): void
    {
        $this->actingAsApi($this->agent)->apiGet($this->uri(['task'], days: 200))->assertStatus(422);
        $this->actingAsApi($this->agent)->apiGet($this->uri(['task'], days: 186))->assertOk();
    }

    /** AC9 + AC27 — le prestataire voit SES interventions, aucune autre, et rien d'autre. */
    public function test_a_service_provider_sees_only_his_scheduled_interventions(): void
    {
        $provider = $this->providerOf($this->agency);

        $his = MaintenanceRequest::factory()->create([
            'property_id' => $this->property->id,
            'assigned_to' => $provider->id,
            'status' => MaintenanceStatus::Assigned,
            'scheduled_at' => now()->addDays(2),
        ]);
        MaintenanceRequest::factory()->create([
            'property_id' => $this->property->id,
            'assigned_to' => User::factory()->create()->id,
            'status' => MaintenanceStatus::Assigned,
            'scheduled_at' => now()->addDays(2),
        ]);
        Booking::factory()->create([
            'property_id' => $this->property->id,
            'customer_id' => Customer::factory()->create()->id,
            'status' => BookingStatus::Confirmed,
            'start_date' => now()->addDay()->toDateString(),
            'end_date' => now()->addDays(2)->toDateString(),
        ]);
        PropertyVisit::factory()->create([
            'property_id' => $this->property->id,
            'visitor_id' => User::factory()->create()->id,
            'status' => VisitStatus::Scheduled,
            'scheduled_at' => now()->addDays(2),
        ]);

        $this->actingAsApi($provider)->apiGet($this->uri(['maintenance']))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.key', "maintenance-{$his->id}");

        $this->actingAsApi($provider)->apiGet($this->uri(['booking', 'visit']))
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    /**
     * TCK-592 — l'agenda suit la policy : une collaboration en pause laisse `assigned_to` en place,
     * mais le prestataire ne garde plus l'intervention (`ProviderEligibility`). Le bien et la date
     * ne lui sont plus servis, ni par la console ni par son lien.
     */
    public function test_a_paused_collaboration_takes_the_intervention_out_of_the_provider_agenda(): void
    {
        $provider = $this->providerOf($this->agency, CollaborationStatus::Paused);
        MaintenanceRequest::factory()->create([
            'property_id' => $this->property->id,
            'assigned_to' => $provider->id,
            'status' => MaintenanceStatus::Assigned,
            'scheduled_at' => now()->addDays(2),
        ]);

        $this->actingAsApi($provider)->apiGet($this->uri(['maintenance']))
            ->assertOk()
            ->assertJsonCount(0, 'data');
        $url = $this->actingAsApi($provider)->postJson('/api/me/calendar-feed')->assertCreated()->json('data.url');
        $this->app['auth']->forgetGuards();
        $this->assertStringNotContainsString('Villa Ngor', (string) $this->get((string) parse_url($url, PHP_URL_PATH))->assertOk()->getContent());

        ServiceProviderAgencyCollaboration::query()->update(['status' => CollaborationStatus::Active->value]);
        $this->actingAsApi($provider)->apiGet($this->uri(['maintenance']))
            ->assertOk()
            ->assertJsonCount(1, 'data');
    }

    private function providerOf(Agency $agency, CollaborationStatus $status = CollaborationStatus::Active): User
    {
        $provider = User::factory()->create();
        $profile = ServiceProviderProfile::factory()->create(['user_id' => $provider->id]);
        ServiceProviderAgencyCollaboration::query()->create([
            'service_provider_profile_id' => $profile->id,
            'agency_id' => $agency->id,
            'status' => $status->value,
            'started_at' => now()->subMonth()->toDateString(),
        ]);

        return $provider;
    }

    /** TCK-4060 (P360.03) — la fin d'un bail en préavis se pose au jour de la sortie, et plus au terme du contrat. */
    public function test_a_lease_under_notice_ends_on_its_effective_date(): void
    {
        $lease = fn (int $terme, int $sortie) => Lease::factory()->create([
            'property_id' => $this->property->id,
            'agency_id' => $this->agency->id,
            'status' => LeaseStatus::Terminating,
            'start_date' => now()->subYear()->toDateString(),
            'end_date' => now()->addDays($terme)->toDateString(),
            'early_termination_effective_date' => now()->addDays($sortie)->toDateString(),
        ]);
        $horsFenetre = $lease(200, 12);
        $dansLaFenetre = $lease(25, 5);

        $starts = collect($this->actingAsApi($this->agent)->apiGet($this->uri(['lease_event']))->assertOk()->json('data'))
            ->map(fn (array $e) => [$e['id'], substr($e['start'], 0, 10)])->sortBy(0)->values()->all();

        $this->assertSame([
            [$horsFenetre->id, now()->addDays(12)->toDateString()],
            [$dansLaFenetre->id, now()->addDays(5)->toDateString()],
        ], $starts);
    }
}
