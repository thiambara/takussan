<?php

namespace Tests\Feature\Maintenance;

use App\Models\Address;
use App\Models\Agency;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\MaintenanceCategory;
use App\Models\Enums\MaintenanceStatus;
use App\Models\Enums\ReviewStatus;
use App\Models\Enums\ServiceProviderProfileStatus;
use App\Models\Enums\UserStatus;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\Review;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\Support\MaintenanceActors;
use Tests\TestCase;

/**
 * TCK-2652 — `GET /api/maintenance-requests/{id}/suggested-providers` : au plus trois prestataires du
 * carnet de l'agence, par la règle écrite dans `SuggestedProvidersController` — métier = catégorie
 * (filtre), zone qui nomme le quartier ou la ville du bien, note moyenne, interventions réalisées.
 */
class SuggestedProvidersTest extends TestCase
{
    use MaintenanceActors, RefreshDatabase;

    private Agency $agency;

    private Property $property;

    private MaintenanceRequest $mr;

    private User $admin;

    private User $tenant;

    protected function setUp(): void
    {
        parent::setUp();

        ['agency' => $this->agency, 'property' => $this->property, 'mr' => $this->mr, 'tenant' => $this->tenant]
            = $this->maintenanceScenario(MaintenanceStatus::Open, ['assigned_to' => null, 'category' => MaintenanceCategory::Plumbing]);
        // Le prestataire du scénario ne doit pas compter : retiré du carnet.
        ServiceProviderProfile::query()->update(['status' => ServiceProviderProfileStatus::Suspended->value]);

        Address::factory()->create([
            'addressable_type' => $this->property->getMorphClass(), 'addressable_id' => $this->property->id,
            'neighborhood' => 'Médina', 'city' => 'Dakar',
        ]);
        $this->admin = User::factory()->create(['phone' => null]);
        AgencyAdminProfile::query()->create(['user_id' => $this->admin->id, 'agency_id' => $this->agency->id]);
    }

    /**
     * @param  list<string>  $trades
     * @param  list<string>  $zones
     */
    private function provider(array $trades, array $zones, ?int $rating = null, int $completed = 0, ?Agency $agency = null, CollaborationStatus $collaboration = CollaborationStatus::Active): ServiceProviderProfile
    {
        $user = $this->providerFor($agency ?? $this->agency, $collaboration);
        $profile = ServiceProviderProfile::query()->where('user_id', $user->id)->firstOrFail();
        $profile->update(['specialties' => $trades, 'service_areas' => $zones]);

        if ($rating !== null) {
            Review::factory()->create([
                'reviewable_type' => ServiceProviderProfile::class, 'reviewable_id' => $profile->id,
                'rating' => $rating, 'status' => ReviewStatus::Approved, 'is_approved' => true,
            ]);
        }
        foreach (range(1, $completed) as $i) {
            if ($completed === 0) {
                break;
            }
            MaintenanceRequest::factory()->create([
                'property_id' => $this->property->id, 'requester_id' => $this->tenant->id,
                'assigned_to' => $user->id, 'status' => $i % 2 === 0 ? MaintenanceStatus::Closed : MaintenanceStatus::Completed,
            ]);
        }

        return $profile;
    }

    public function test_the_rule_filters_the_trade_then_ranks_zone_rating_and_completed_work(): void
    {
        $zoneLow = $this->provider(['plumbing'], ['medina'], rating: 3);
        $zoneHighFew = $this->provider(['plumbing', 'electrical'], ['Plateau', ' DAKAR '], rating: 4);
        $zoneHighMany = $this->provider(['plumbing'], ['Médina'], rating: 4, completed: 2);
        $this->provider(['plumbing'], ['Thiès'], rating: 5);                // hors zone : quatrième
        $this->provider(['electrical'], ['Médina'], rating: 5);             // autre métier
        $this->provider(['plumbing'], ['Médina'], rating: 5, collaboration: CollaborationStatus::Paused);
        $this->provider(['plumbing'], ['Médina'], rating: 5, agency: Agency::factory()->create());

        Sanctum::actingAs($this->admin);
        $data = $this->getJson("/api/maintenance-requests/{$this->mr->id}/suggested-providers")->assertOk()->json('data');

        $this->assertSame([$zoneHighMany->id, $zoneHighFew->id, $zoneLow->id], array_column($data, 'id'));
        $this->assertSame('plumbing', $data[0]['matching_trade']);
        $this->assertSame('Médina', $data[0]['matching_zone']);
        $this->assertSame(' DAKAR ', $data[1]['matching_zone']);
        $this->assertSame(4.0, (float) $data[0]['average_rating']);
        $this->assertSame(2, $data[0]['completed_interventions_count']);
        $this->assertSame(0, $data[1]['completed_interventions_count']);
    }

    /** Sans avis, après les notés ; sans zone, après ceux de la zone ; au plus trois. */
    public function test_unrated_and_out_of_zone_come_last_and_three_at_most(): void
    {
        $outOfZoneRated = $this->provider(['plumbing'], ['Thiès'], rating: 5);
        $inZoneUnrated = $this->provider(['plumbing'], ['Dakar']);
        $inZoneRated = $this->provider(['plumbing'], ['Dakar'], rating: 1);
        $this->provider(['plumbing'], [], completed: 3);

        Sanctum::actingAs($this->admin);
        $data = $this->getJson("/api/maintenance-requests/{$this->mr->id}/suggested-providers")->assertOk()->json('data');

        $this->assertSame([$inZoneRated->id, $inZoneUnrated->id, $outOfZoneRated->id], array_column($data, 'id'));
        $this->assertNull($data[1]['average_rating']);
        $this->assertNull($data[2]['matching_zone']);
    }

    /** Ni le locataire, ni un prestataire, ni le personnel d'une autre agence n'énumèrent le carnet. */
    public function test_only_who_reads_the_agency_directory_gets_suggestions(): void
    {
        $assigned = $this->provider(['plumbing'], ['Dakar']);
        $this->mr->update(['assigned_to' => $assigned->user_id]);

        Sanctum::actingAs($this->tenant);
        $this->getJson("/api/maintenance-requests/{$this->mr->id}/suggested-providers")->assertForbidden();

        Sanctum::actingAs(User::query()->findOrFail($assigned->user_id));
        $this->getJson("/api/maintenance-requests/{$this->mr->id}/suggested-providers")->assertForbidden();

        $stranger = User::factory()->create();
        AgencyAdminProfile::query()->create(['user_id' => $stranger->id, 'agency_id' => Agency::factory()->create()->id]);
        Sanctum::actingAs($stranger);
        $this->getJson("/api/maintenance-requests/{$this->mr->id}/suggested-providers")->assertForbidden();
    }

    /** TCK-2713 — `structural` est servie par le maçon : ni le plombier ni l'électricien. */
    public function test_structural_suggests_the_mason(): void
    {
        $this->mr->update(['category' => MaintenanceCategory::Structural]);
        $mason = $this->provider(['masonry'], ['Médina'], rating: 4);
        // Invité par l'agence, avec le vocabulaire des catégories : il correspond toujours.
        $invited = $this->provider(['structural'], ['Médina'], rating: 3);
        $this->provider(['plumbing', 'electrical'], ['Médina'], rating: 5);

        Sanctum::actingAs($this->admin);
        $data = $this->getJson("/api/maintenance-requests/{$this->mr->id}/suggested-providers")->assertOk()->json('data');

        $this->assertSame([$mason->id, $invited->id], array_column($data, 'id'));
        $this->assertSame('masonry', $data[0]['matching_trade']);
        $this->assertSame('structural', $data[1]['matching_trade']);
    }

    /** TCK-2713 — `appliance` est servie par la climatisation puis l'électricité ; chacun porte son métier. */
    public function test_appliance_suggests_climate_control_and_electrical_each_with_its_trade(): void
    {
        $this->mr->update(['category' => MaintenanceCategory::Appliance]);
        $clim = $this->provider(['climate_control'], ['Médina'], rating: 5);
        $elec = $this->provider(['electrical'], ['Médina'], rating: 4);
        $both = $this->provider(['electrical', 'climate_control'], ['Médina'], rating: 3);
        $this->provider(['plumbing'], ['Médina'], rating: 5);

        Sanctum::actingAs($this->admin);
        $data = collect($this->getJson("/api/maintenance-requests/{$this->mr->id}/suggested-providers")->assertOk()->json('data'))
            ->keyBy('id');

        $this->assertEqualsCanonicalizing([$clim->id, $elec->id, $both->id], $data->keys()->all());
        $this->assertSame('climate_control', $data[$clim->id]['matching_trade']);
        $this->assertSame('electrical', $data[$elec->id]['matching_trade']);
        $this->assertSame('climate_control', $data[$both->id]['matching_trade']);
    }

    /** TCK-2713 — `other` ne suggère personne, pas même qui a coché « Autre ». */
    public function test_other_suggests_nobody(): void
    {
        $this->mr->update(['category' => MaintenanceCategory::Other]);
        $this->provider(['other'], ['Médina'], rating: 5);

        Sanctum::actingAs($this->admin);
        $this->assertSame([], $this->getJson("/api/maintenance-requests/{$this->mr->id}/suggested-providers")->assertOk()->json('data'));
    }

    /**
     * P281.03 (TCK-3367) — tout prestataire proposé, par la suggestion ou par le carnet assignable, est
     * accepté par `PATCH`. Un compte bloqué, supprimé ou absent n'occupe pas une des trois places.
     */
    public function test_whoever_is_offered_can_be_assigned(): void
    {
        $open = $this->provider(['plumbing'], ['Thiès']);
        $refused = [];
        foreach ([UserStatus::Blocked, UserStatus::Deleted] as $status) {
            $profile = $this->provider(['plumbing'], ['Médina'], rating: 5);
            User::query()->whereKey($profile->user_id)->update(['status' => $status->value]);
            $refused[] = $profile;
        }
        $trashed = $this->provider(['plumbing'], ['Médina'], rating: 5);
        User::query()->findOrFail($trashed->user_id)->delete();
        $refused[] = $trashed;
        $this->provider(['plumbing'], ['Médina'], collaboration: CollaborationStatus::Ended);

        Sanctum::actingAs($this->admin);
        $url = "/api/maintenance-requests/{$this->mr->id}";
        $directory = "/api/agencies/{$this->agency->id}/service-providers?filter[status]=active";

        $this->assertSame([$open->id], array_column($this->getJson("{$url}/suggested-providers")->assertOk()->json('data'), 'id'));
        $this->assertSame([$open->id], array_column($this->getJson("{$directory}&filter[assignable]=1")->assertOk()->json('data'), 'id'));
        // Le carnet lui-même ne change pas : il montre encore les comptes bloqués.
        $this->assertContains($refused[0]->id, array_column($this->getJson($directory)->assertOk()->json('data'), 'id'));

        foreach ($refused as $profile) {
            $this->patchJson($url, ['assigned_to' => $profile->user_id])->assertUnprocessable()->assertJsonValidationErrors(['assigned_to']);
        }
        $this->patchJson($url, ['assigned_to' => $open->user_id])->assertOk();
    }

    /** P281.03 (TCK-3367) — le carnet assignable n'ouvre pas une collaboration que l'assignation refuse. */
    public function test_the_assignable_directory_ignores_a_wider_collaboration_filter(): void
    {
        $active = $this->provider(['plumbing'], []);
        $this->provider(['plumbing'], [], collaboration: CollaborationStatus::Paused);

        Sanctum::actingAs($this->admin);
        $data = $this->getJson("/api/agencies/{$this->agency->id}/service-providers?filter[assignable]=1&filter[collaboration_status]=active,paused")
            ->assertOk()->json('data');

        $this->assertSame([$active->id], array_column($data, 'id'));
    }

    /** Le prestataire assigné refuse la demande, par la vraie route. */
    private function decline(ServiceProviderProfile $profile, ?MaintenanceRequest $mr = null): void
    {
        $mr ??= $this->mr;
        $mr->refresh()->update(['assigned_to' => $profile->user_id, 'status' => MaintenanceStatus::Assigned]);
        Sanctum::actingAs(User::query()->findOrFail($profile->user_id));
        $this->postJson("/api/maintenance-requests/{$mr->id}/decline", ['reason' => 'Pas disponible'])->assertOk();
    }

    /**
     * P281.08 (TCK-3375, décision du porteur) — qui a refusé CETTE demande passe après tous les autres,
     * avant la coupe à trois ; à l'intérieur de chaque groupe, l'ordre écrit ne change pas.
     */
    public function test_who_declined_this_request_comes_after_everyone_else(): void
    {
        $best = $this->provider(['plumbing'], ['Médina'], rating: 5);
        $second = $this->provider(['plumbing'], ['Médina'], rating: 4);
        $third = $this->provider(['plumbing'], ['Thiès'], rating: 3);
        $fourth = $this->provider(['plumbing'], ['Thiès'], rating: 2);

        $this->travelTo('2026-12-10 09:00:00');
        $this->decline($best);
        $this->travelTo('2026-12-12 09:00:00');
        $this->decline($second);
        $this->travelTo('2026-12-13 09:00:00');

        Sanctum::actingAs($this->admin);
        $url = "/api/maintenance-requests/{$this->mr->id}/suggested-providers";
        $data = $this->getJson($url)->assertOk()->json('data');
        $this->assertSame([$third->id, $fourth->id, $best->id], array_column($data, 'id'));
        $this->assertSame([null, null, '2026-12-10T09:00:00+00:00'], array_column($data, 'declined_at'));

        // Un second refus du même : la date est celle du dernier.
        $this->decline($best);
        Sanctum::actingAs($this->admin);
        $this->assertSame('2026-12-13T09:00:00+00:00', $this->getJson($url)->assertOk()->json('data.2.declined_at'));
    }

    /** P281.08 (TCK-3375) — seul du carnet, il reste proposé avec sa mention, et se réassigne ; ailleurs, rien n'est dit. */
    public function test_a_lone_decliner_stays_offered_and_another_request_ignores_the_refusal(): void
    {
        $alone = $this->provider(['plumbing'], ['Médina']);
        $other = MaintenanceRequest::factory()->create([
            'property_id' => $this->property->id, 'requester_id' => $this->tenant->id,
            'category' => MaintenanceCategory::Plumbing, 'status' => MaintenanceStatus::Open, 'assigned_to' => null,
        ]);
        $this->decline($alone);

        Sanctum::actingAs($this->admin);
        $data = $this->getJson("/api/maintenance-requests/{$this->mr->id}/suggested-providers")->assertOk()->json('data');
        $this->assertSame([$alone->id], array_column($data, 'id'));
        $this->assertNotNull($data[0]['declined_at']);
        $this->assertNull($this->getJson("/api/maintenance-requests/{$other->id}/suggested-providers")->assertOk()->json('data.0.declined_at'));
        $this->patchJson("/api/maintenance-requests/{$this->mr->id}", ['assigned_to' => $alone->user_id])->assertOk();
    }
}
