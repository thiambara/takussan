<?php

namespace Tests\Feature\Public;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\VisitStatus;
use App\Models\Enums\VisitType;
use App\Models\Enums\VisitWindow;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PropertyVisitRequestTest extends TestCase
{
    use RefreshDatabase;

    public function test_anonymous_visit_request_with_contact_triplet_returns_201(): void
    {
        $property = Property::factory()->published()->create();

        $response = $this->postJson("/api/public/properties/{$property->slug}/visit-request", [
            'scheduled_at' => now()->addDays(2)->setTime(10, 0)->toIso8601String(),
            'visitor_name' => 'Awa Ndiaye',
            'visitor_email' => 'awa@example.com',
            'visitor_phone' => '+221770000000',
        ]);

        $response->assertCreated()->assertJsonStructure([
            'data' => ['id', 'property_id', 'status', 'type', 'scheduled_at'],
        ]);

        $this->assertDatabaseHas('property_visits', [
            'property_id' => $property->id,
            'visitor_id' => null,
            'visitor_email' => 'awa@example.com',
            'visitor_phone' => '+221770000000',
            'status' => VisitStatus::Scheduled->value,
            'type' => VisitType::InPerson->value,
        ]);
    }

    public function test_authenticated_visit_request_returns_201_and_uses_user(): void
    {
        $property = Property::factory()->published()->create();
        $user = User::factory()->create();
        Sanctum::actingAs($user);

        $response = $this->postJson("/api/public/properties/{$property->slug}/visit-request", [
            'scheduled_at' => now()->addDays(3)->setTime(10, 0)->toIso8601String(),
            'duration_minutes' => 45,
        ]);

        $response->assertCreated();
        $this->assertDatabaseHas('property_visits', [
            'property_id' => $property->id,
            'visitor_id' => $user->id,
            'duration_minutes' => 45,
            'status' => VisitStatus::Scheduled->value,
        ]);

        // TCK-967 (P45.04, ex-`VisitRequestResponseShapeTest`, versé par TCK-3017) — la ressource passe par
        // `resolve()` : une relation non chargée est omise, jamais rendue en objet vide.
        foreach (['property', 'visitor', 'agent', 'customer'] as $cle) {
            $response->assertJsonMissingPath("data.{$cle}");
        }
        $this->assertStringNotContainsString(':{}', $response->getContent());
    }

    /**
     * Real Bearer token flow (no Sanctum::actingAs): the route lives outside
     * `auth:sanctum`, so the `ResolveActiveProfile` middleware must resolve
     * the user from the token and propagate it to the default guard so
     * `$request->user()` works in the controller. Without this, anonymous
     * validation rules kick in and the request 422s on `visitor_name`.
     */
    public function test_authenticated_visit_request_with_bearer_token_recognises_user(): void
    {
        $property = Property::factory()->published()->create();
        $user = User::factory()->create();
        $token = $user->createToken('test-visit')->plainTextToken;

        $response = $this->postJson(
            "/api/public/properties/{$property->slug}/visit-request",
            [
                'scheduled_at' => now()->addDays(2)->setTime(10, 0)->toIso8601String(),
                'type' => VisitType::InPerson->value,
            ],
            ['Authorization' => "Bearer {$token}"],
        );

        $response->assertCreated();
        $this->assertDatabaseHas('property_visits', [
            'property_id' => $property->id,
            'visitor_id' => $user->id,
            'status' => VisitStatus::Scheduled->value,
        ]);
    }

    public function test_anonymous_missing_contact_returns_422(): void
    {
        $property = Property::factory()->published()->create();

        $this->postJson("/api/public/properties/{$property->slug}/visit-request", [
            'scheduled_at' => now()->addDays(1)->setTime(10, 0)->toIso8601String(),
        ])->assertUnprocessable();
    }

    public function test_scheduled_in_past_returns_422(): void
    {
        $property = Property::factory()->published()->create();

        $this->postJson("/api/public/properties/{$property->slug}/visit-request", [
            'scheduled_at' => now()->subDay()->toIso8601String(),
            'visitor_name' => 'A',
            'visitor_email' => 'a@b.com',
            'visitor_phone' => '+221770000000',
        ])->assertUnprocessable();
    }

    public function test_authenticated_throttle_keyed_per_user_so_shared_ip_does_not_block_others(): void
    {
        // Two authenticated visitors share the same forwarded IP. User A
        // burning the 10/hour quota must not lock user B out — the named
        // limiter keys on `user:<id>` when a valid Sanctum token is present.
        $property = Property::factory()->published()->create();
        $userA = User::factory()->create();
        $userB = User::factory()->create();
        $tokenA = $userA->createToken('test-visit')->plainTextToken;
        $tokenB = $userB->createToken('test-visit')->plainTextToken;
        $payload = [
            'scheduled_at' => now()->addDays(2)->setTime(10, 0)->toIso8601String(),
            'type' => VisitType::InPerson->value,
        ];

        // TCK-590 — la demande publique compte désormais le quota de 3 visites actives PAR BIEN :
        // les dix demandes de A portent donc sur dix biens, pour n'éprouver que le limiteur.
        for ($i = 0; $i < 10; $i++) {
            $autre = Property::factory()->published()->create();
            $this->withHeaders([
                'X-Forwarded-For' => '203.0.113.88',
                'Authorization' => "Bearer {$tokenA}",
            ])
                ->postJson("/api/public/properties/{$autre->slug}/visit-request", $payload)
                ->assertCreated();
        }
        $this->withHeaders([
            'X-Forwarded-For' => '203.0.113.88',
            'Authorization' => "Bearer {$tokenA}",
        ])
            ->postJson("/api/public/properties/{$property->slug}/visit-request", $payload)
            ->assertStatus(429);

        $this->withHeaders([
            'X-Forwarded-For' => '203.0.113.88',
            'Authorization' => "Bearer {$tokenB}",
        ])
            ->postJson("/api/public/properties/{$property->slug}/visit-request", $payload)
            ->assertCreated();
    }

    public function test_unknown_slug_returns_404(): void
    {
        $this->postJson('/api/public/properties/unknown-slug/visit-request', [
            'scheduled_at' => now()->addDay()->setTime(10, 0)->toIso8601String(),
        ])->assertNotFound();
    }

    /** @return array{0: Agency, 1: User, 2: Property} l'agence, le bailleur et son bien publié */
    private function bienDAgence(): array
    {
        $agency = Agency::factory()->create();
        $bailleur = User::factory()->withOwnerProfile($agency)->create();
        // Une admin : elle recevait l'avis d'une demande sans objet.
        AgencyAdminProfile::factory()->create(['user_id' => User::factory(), 'agency_id' => $agency->id]);

        return [$agency, $bailleur, Property::factory()->published()->create(['user_id' => $bailleur->id, 'agency_id' => $agency->id])];
    }

    private function creneau(): string
    {
        return now()->addDays(2)->setTime(10, 0)->toIso8601String();
    }

    /** Le propriétaire ne demande pas la visite de son bien, par aucune des deux portes : ni visite, ni avis à l'agence. */
    public function test_the_owner_cannot_request_a_visit_of_his_own_property(): void
    {
        [, $bailleur, $property] = $this->bienDAgence();
        $sansAgence = Property::factory()->published()->create(['user_id' => $bailleur->id, 'agency_id' => null]);
        Notification::fake();
        Sanctum::actingAs($bailleur);

        foreach ([$property, $sansAgence] as $sien) {
            $this->postJson("/api/public/properties/{$sien->slug}/visit-request", ['scheduled_at' => $this->creneau()])
                ->assertForbidden()->assertJsonPath('code', 'visit.own_property');
            $this->postJson('/api/property-visits', ['property_id' => $sien->id, 'scheduled_at' => $this->creneau()])
                ->assertForbidden()->assertJsonPath('code', 'visit.own_property');
        }

        $this->assertDatabaseCount('property_visits', 0);
        $this->assertDatabaseCount('customers', 0);
        Notification::assertNothingSent();
    }

    /** `properties.user_id` est le créateur (TCK-1718) : l'agent qui a saisi le bien n'en est pas le propriétaire. */
    public function test_the_agent_who_created_the_property_can_still_request_a_visit(): void
    {
        [$agency] = $this->bienDAgence();
        $agent = User::factory()->withAgentProfile($agency)->create();
        $property = Property::factory()->published()->create(['user_id' => $agent->id, 'agency_id' => $agency->id]);
        Sanctum::actingAs($agent);

        $this->postJson("/api/public/properties/{$property->slug}/visit-request", ['scheduled_at' => $this->creneau()])
            ->assertCreated();
    }

    /** L'hôte individuel, bailleur et administrateur, planifie toujours la visite d'un client sur son bien. */
    public function test_an_individual_host_still_plans_a_visit_for_a_customer(): void
    {
        [$agency, $hote, $property] = $this->bienDAgence();
        AgencyAdminProfile::factory()->create(['user_id' => $hote->id, 'agency_id' => $agency->id]);
        $customer = Customer::factory()->create(['agency_id' => $agency->id]);
        Sanctum::actingAs($hote);

        $this->postJson('/api/property-visits', [
            'property_id' => $property->id,
            'customer_id' => $customer->id,
            'scheduled_at' => $this->creneau(),
        ])->assertCreated()->assertJsonPath('data.status', VisitStatus::Confirmed->value);
    }

    /* ───────────── TCK-3959 (P339.06) — les visites du compte qui comptent dans les trois ───────────── */

    /** @param  array<string, mixed>  $attributs */
    private function visiteDe(User $visiteur, Property $bien, array $attributs = []): PropertyVisit
    {
        return PropertyVisit::factory()->create($attributs + [
            'property_id' => $bien->id, 'visitor_id' => $visiteur->id, 'customer_id' => null,
            'status' => VisitStatus::Confirmed, 'scheduled_at' => now()->addDays(2), 'preferred_window' => null, 'duration_minutes' => 30,
        ]);
    }

    /** L'écran lit la règle même du refus : fiche client comprise, closes et passées exclues, la plus proche d'abord. */
    public function test_a_visitor_reads_his_visits_that_count_towards_the_limit(): void
    {
        [$agency, , $property] = $this->bienDAgence();
        $visiteur = User::factory()->create();
        $fiche = Customer::factory()->create(['agency_id' => $agency->id, 'user_id' => $visiteur->id]);
        $parLaFiche = $this->visiteDe($visiteur, $property, ['visitor_id' => null, 'customer_id' => $fiche->id, 'scheduled_at' => now()->addDays(4)]);
        $tranche = $this->visiteDe($visiteur, $property, ['status' => VisitStatus::Scheduled, 'scheduled_at' => now()->addDays(3), 'preferred_window' => VisitWindow::Afternoon]);
        $this->visiteDe($visiteur, $property, ['scheduled_at' => now()->subHour()]);
        $this->visiteDe($visiteur, $property, ['status' => VisitStatus::Cancelled]);
        $this->visiteDe($visiteur, Property::factory()->published()->create());
        $this->visiteDe(User::factory()->create(), $property);
        Sanctum::actingAs($visiteur);

        $this->getJson("/api/public/properties/{$property->slug}/my-visits")
            ->assertOk()
            ->assertExactJson(['data' => [
                'max' => 3,
                'visits' => [
                    ['id' => $tranche->id, 'status' => 'scheduled', 'scheduled_at' => $tranche->scheduled_at->utc()->toAtomString(), 'preferred_window' => 'afternoon'],
                    ['id' => $parLaFiche->id, 'status' => 'confirmed', 'scheduled_at' => $parLaFiche->scheduled_at->utc()->toAtomString(), 'preferred_window' => null],
                ],
            ]]);
    }

    /** Le personnel ne lit ici que ses propres demandes, jamais celles des visiteurs ; sans compte, rien. */
    public function test_an_agent_does_not_read_the_visits_of_others_there(): void
    {
        [$agency, , $property] = $this->bienDAgence();
        $this->visiteDe(User::factory()->create(), $property);

        $this->getJson("/api/public/properties/{$property->slug}/my-visits")->assertUnauthorized();

        Sanctum::actingAs(User::factory()->withAgentProfile($agency)->create());
        $this->getJson("/api/public/properties/{$property->slug}/my-visits")
            ->assertOk()->assertJsonPath('data.visits', []);
    }

    /** Une visite dont l'heure de fin est passée, que l'agence n'a pas close, ne retient plus un des trois créneaux. */
    public function test_a_past_visit_left_open_no_longer_counts(): void
    {
        $property = Property::factory()->published()->create();
        $visiteur = User::factory()->create();
        $this->visiteDe($visiteur, $property);
        $this->visiteDe($visiteur, $property, ['scheduled_at' => now()->addDays(3)]);
        $passee = $this->visiteDe($visiteur, $property, ['scheduled_at' => now()->subMinutes(29)]);
        Sanctum::actingAs($visiteur);
        $demander = fn () => $this->postJson("/api/public/properties/{$property->slug}/visit-request", ['scheduled_at' => $this->creneau()]);

        // Commencée, pas finie : elle compte encore.
        $demander()->assertStatus(422)->assertJsonPath('code', 'visit.active_limit_reached');

        $passee->forceFill(['scheduled_at' => now()->subMinutes(30)])->saveQuietly();
        $demander()->assertCreated();
        $demander()->assertCreated(); // la même demande, rejouée
        $this->assertDatabaseCount('property_visits', 4);
    }

    /** Une tranche n'a pas d'heure de fin : elle compte jusqu'au bout de son jour, à Dakar. */
    public function test_a_window_visit_counts_until_the_end_of_its_day(): void
    {
        $this->travelTo('2026-11-10 20:00:00');
        $property = Property::factory()->published()->create();
        $visiteur = User::factory()->create();
        $this->visiteDe($visiteur, $property, ['status' => VisitStatus::Scheduled, 'scheduled_at' => VisitWindow::Morning->startOn('2026-11-10'), 'preferred_window' => VisitWindow::Morning]);
        Sanctum::actingAs($visiteur);
        $lire = fn () => $this->getJson("/api/public/properties/{$property->slug}/my-visits")->assertOk()->json('data.visits');

        $this->assertCount(1, $lire());
        $this->travelTo('2026-11-11 00:00:00');
        $this->assertCount(0, $lire());
    }
}
