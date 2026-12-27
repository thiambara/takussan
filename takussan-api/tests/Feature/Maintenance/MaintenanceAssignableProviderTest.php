<?php

namespace Tests\Feature\Maintenance;

use App\Models\Agency;
use App\Models\Enums\CollaborationStatus;
use App\Models\Enums\ServiceProviderProfileStatus;
use App\Models\Enums\UserStatus;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\User;
use App\Rules\PersonnelDeLAgence;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\MaintenanceActors;
use Tests\TestCase;

/**
 * TCK-592 — AC3 : `assigned_to` ne reçoit qu'un compte assignable au bien.
 *
 * Il n'était validé que par `exists:users,id` : n'importe quel compte recevait la demande, et avec
 * elle le bien, le quartier et l'e-mail du demandeur. Le témoin (`active` + profil `active` → 200)
 * garde la règle d'un refus universel.
 */
class MaintenanceAssignableProviderTest extends TestCase
{
    use MaintenanceActors, RefreshDatabase;

    public function test_account_without_collaboration_is_refused_on_update(): void
    {
        ['mr' => $mr, 'landlord' => $landlord, 'provider' => $current] = $this->maintenanceScenario();

        Sanctum::actingAs($landlord);

        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => User::factory()->create()->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('assigned_to');

        $this->assertSame($current->id, $mr->refresh()->assigned_to);
    }

    public function test_provider_of_another_agency_is_refused(): void
    {
        ['mr' => $mr, 'landlord' => $landlord] = $this->maintenanceScenario();
        $elsewhere = $this->providerFor(Agency::factory()->create());

        Sanctum::actingAs($landlord);

        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $elsewhere->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('assigned_to');
    }

    public function test_ended_collaboration_is_refused(): void
    {
        ['mr' => $mr, 'landlord' => $landlord, 'agency' => $agency] = $this->maintenanceScenario();
        $ended = $this->providerFor($agency, CollaborationStatus::Ended);

        Sanctum::actingAs($landlord);

        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $ended->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('assigned_to');
    }

    public function test_suspended_profile_is_refused(): void
    {
        ['mr' => $mr, 'landlord' => $landlord, 'agency' => $agency] = $this->maintenanceScenario();
        $suspended = $this->providerFor($agency, profile: ServiceProviderProfileStatus::Suspended);

        Sanctum::actingAs($landlord);

        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $suspended->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('assigned_to');
    }

    /** Témoin — collaboration `active`, profil `active`. */
    public function test_active_provider_is_assigned(): void
    {
        ['mr' => $mr, 'landlord' => $landlord, 'agency' => $agency] = $this->maintenanceScenario();
        $other = $this->providerFor($agency);

        Sanctum::actingAs($landlord);

        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $other->id])
            ->assertOk()
            ->assertJsonPath('data.assigned_to', $other->id);
    }

    /** Option retenue par défaut : un membre de l'équipe de l'agence est assignable. */
    public function test_team_member_is_assignable(): void
    {
        ['mr' => $mr, 'landlord' => $landlord, 'agency' => $agency] = $this->maintenanceScenario();
        $agent = $this->agentOf($agency);

        Sanctum::actingAs($landlord);

        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $agent->id])
            ->assertOk();
    }

    /**
     * P120.03 — la cible est jugée comme le personnel des visites ({@see PersonnelDeLAgence::estPersonnel()}) :
     * un agent au compte bloqué n'est plus joignable, il ne reçoit pas l'intervention.
     */
    public function test_blocked_team_member_is_refused(): void
    {
        ['mr' => $mr, 'landlord' => $landlord, 'agency' => $agency, 'provider' => $current] = $this->maintenanceScenario();
        $agent = $this->agentOf($agency, ['status' => UserStatus::Blocked]);

        Sanctum::actingAs($landlord);

        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $agent->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('assigned_to');

        $this->assertSame($current->id, $mr->refresh()->assigned_to);
    }

    /** P120.03 — un prestataire actif au compte bloqué n'est pas joignable non plus. */
    public function test_blocked_provider_account_is_refused(): void
    {
        ['mr' => $mr, 'landlord' => $landlord, 'agency' => $agency] = $this->maintenanceScenario();
        $blocked = $this->providerFor($agency, userAttributes: ['status' => UserStatus::Blocked]);

        Sanctum::actingAs($landlord);

        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $blocked->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('assigned_to');
    }

    /**
     * P343.01 (TCK-3961) — l'assigné que la demande porte déjà n'est pas rejugé : le renvoyer avec un créneau, une
     * fois en pause ou bloqué, rendait 422 sur un champ que personne n'avait touché. L'acceptation reste.
     */
    #[DataProvider('assignesQuiNeLeSeraientPlus')]
    public function test_the_unchanged_assignee_is_not_judged_again(string $etat): void
    {
        ['mr' => $mr, 'landlord' => $landlord, 'agency' => $agency, 'provider' => $current] = $this->maintenanceScenario(attributes: ['accepted_at' => now()]);
        match ($etat) {
            'collaboration en pause' => ServiceProviderAgencyCollaboration::query()->where('agency_id', $agency->id)->update(['status' => CollaborationStatus::Paused->value]),
            'compte bloqué' => $current->update(['status' => UserStatus::Blocked]),
            'compte supprimé' => $current->delete(),
        };
        $creneau = now()->addDays(3)->startOfMinute();

        Sanctum::actingAs($landlord);

        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $current->id, 'scheduled_at' => $creneau->toISOString()])
            ->assertOk();

        $mr->refresh();
        $this->assertTrue($creneau->equalTo($mr->scheduled_at));
        $this->assertSame($current->id, $mr->assigned_to);
        $this->assertNotNull($mr->accepted_at);

        // Un AUTRE compte dans le même état reste refusé.
        $autre = $this->providerFor($agency, CollaborationStatus::Paused);
        $this->patchJson("/api/maintenance-requests/{$mr->id}", ['assigned_to' => $autre->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('assigned_to');
    }

    /** @return array<string, array{string}> */
    public static function assignesQuiNeLeSeraientPlus(): array
    {
        return [
            'collaboration en pause' => ['collaboration en pause'],
            'compte bloqué' => ['compte bloqué'],
            'compte supprimé' => ['compte supprimé'],
        ];
    }

    public function test_store_refuses_an_unassignable_account(): void
    {
        ['property' => $property, 'landlord' => $landlord] = $this->maintenanceScenario();

        Sanctum::actingAs($landlord);

        $this->postJson('/api/maintenance-requests', $this->body($property->id, User::factory()->create()->id))
            ->assertUnprocessable()
            ->assertJsonValidationErrors('assigned_to');
    }

    public function test_store_accepts_an_active_provider(): void
    {
        ['property' => $property, 'landlord' => $landlord, 'agency' => $agency] = $this->maintenanceScenario();
        $provider = $this->providerFor($agency);

        Sanctum::actingAs($landlord);

        $this->postJson('/api/maintenance-requests', $this->body($property->id, $provider->id))
            ->assertCreated()
            ->assertJsonPath('data.assigned_to', $provider->id);
    }

    /** @return array<string, mixed> */
    private function body(int $propertyId, int $assignee): array
    {
        return [
            'property_id' => $propertyId,
            'assigned_to' => $assignee,
            'title' => 'Fuite sous évier',
            'description' => 'Goutte à goutte continu',
            'category' => 'plumbing',
        ];
    }

    // TCK-3017 — ex-Api/MaintenanceAssignmentTest : un tiers n'assigne pas, le prestataire qui a accepté planifie.

    public function test_unrelated_user_cannot_assign_provider(): void
    {
        ['mr' => $mr, 'agency' => $agency] = $this->maintenanceScenario(attributes: ['assigned_to' => null]);
        $provider = $this->providerFor($agency);

        Sanctum::actingAs(User::factory()->create());

        $this->patchJson("/api/maintenance-requests/{$mr->id}", [
            'assigned_to' => $provider->id,
        ])->assertForbidden();

        $this->assertNull(MaintenanceRequest::query()->find($mr->id)->assigned_to);
    }

    /** Le prestataire qui a ACCEPTÉ planifie son passage. */
    public function test_assigned_provider_can_update_request_after_assignment(): void
    {
        ['mr' => $mr, 'provider' => $provider] = $this->maintenanceScenario(attributes: ['accepted_at' => now()]);

        Sanctum::actingAs($provider);

        $this->patchJson("/api/maintenance-requests/{$mr->id}", [
            'scheduled_at' => now()->addDays(2)->toISOString(),
        ])->assertOk();
    }
}
