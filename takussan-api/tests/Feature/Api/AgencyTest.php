<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\ApiTestCase;
use Tests\Concerns\InteractsWithMeilisearch;

class AgencyTest extends ApiTestCase
{
    // TCK-281 — `Agency` est desormais `Searchable` : `filter[search]` passe
    // par Meilisearch, et la synchronisation Scout est coupee par defaut pour
    // toute la suite (cf. Tests\TestCase). Sans ce concern, rien n'est indexe
    // et la recherche cherche dans le vide.
    use InteractsWithMeilisearch;
    use RefreshDatabase;

    /** TCK-2311 (P225.06) — `POST /api/agencies` est retirée : l'agence vient de la fabrique. */
    public function test_primary_admin_lists_its_agency(): void
    {
        $user = User::factory()->create();
        Agency::factory()->create(['primary_admin_id' => $user->id, 'name' => 'Takussan Immo']);
        Sanctum::actingAs($user);

        $this->getJson('/api/agencies')
            ->assertOk()
            ->assertJsonPath('meta.total', 1)
            ->assertJsonPath('data.0.name', 'Takussan Immo');
    }

    /** TCK-3090 (ADR-0144) — la liste de toutes les agences est celle de la console ; ici, un admin de deux agences. */
    public function test_a_multi_agency_member_lists_his_agencies_with_sparse_fields(): void
    {
        $agencyA = Agency::factory()->create(['name' => 'Alpha Scope']);
        $agencyB = Agency::factory()->create(['name' => 'Beta Scope']);
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agencyA]);
        AgentProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agencyB->id]);
        $this->indexSearchable(Agency::class);

        $names = collect($this->getJson('/api/agencies?fields[agencies]=id,name,slug&filter[search]=Scope&sort=name&per_page=50')
            ->assertOk()
            ->json('data'))->pluck('name');

        $this->assertTrue($names->contains($agencyA->name));
        $this->assertTrue($names->contains($agencyB->name));
    }

    public function test_agency_admin_lists_only_profile_agencies(): void
    {
        $agencyA = Agency::factory()->create(['name' => 'Visible Agency']);
        $agencyB = Agency::factory()->create(['name' => 'Hidden Agency']);
        $this->apiActingAsRole('agency_admin', ['agency' => $agencyA]);

        $ids = collect($this->getJson('/api/agencies?per_page=50')
            ->assertOk()
            ->json('data'))->pluck('id');

        $this->assertTrue($ids->contains($agencyA->id));
        $this->assertFalse($ids->contains($agencyB->id));
    }

    public function test_multi_agency_admin_lists_only_their_agencies(): void
    {
        $agencyA = Agency::factory()->create();
        $agencyB = Agency::factory()->create();
        $agencyC = Agency::factory()->create();
        $admin = $this->apiActingAsRole('agency_admin', ['agency' => $agencyA]);
        AgentProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agencyB->id]);

        $ids = collect($this->getJson('/api/agencies?per_page=50')
            ->assertOk()
            ->json('data'))->pluck('id');

        $this->assertTrue($ids->contains($agencyA->id));
        $this->assertTrue($ids->contains($agencyB->id));
        $this->assertFalse($ids->contains($agencyC->id));
    }

    public function test_agency_show_masks_out_of_scope_agency(): void
    {
        $agencyA = Agency::factory()->create();
        $agencyB = Agency::factory()->create();
        $this->apiActingAsRole('agency_admin', ['agency' => $agencyA]);

        $this->getJson("/api/agencies/{$agencyA->id}?fields[agencies]=id,name,slug")
            ->assertOk()
            ->assertJsonPath('data.id', $agencyA->id);
        $this->getJson("/api/agencies/{$agencyB->id}?fields[agencies]=id,name,slug")
            ->assertNotFound();
    }

    public function test_user_without_agency_profile_gets_empty_agency_list(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson('/api/agencies')
            ->assertOk()
            ->assertJsonPath('meta.total', 0);
    }

    public function test_only_primary_admin_can_update_agency(): void
    {
        $admin = User::factory()->create();
        $other = User::factory()->create();
        $agency = Agency::factory()->create(['primary_admin_id' => $admin->id]);

        Sanctum::actingAs($other);
        $this->patchJson("/api/agencies/{$agency->id}", ['name' => 'hijack'])
            ->assertForbidden();

        Sanctum::actingAs($admin);
        $this->patchJson("/api/agencies/{$agency->id}", ['name' => 'New Name'])
            ->assertOk()
            ->assertJsonPath('data.name', 'New Name');
    }

    /** TCK-597 (AC14) — la case « modérer les annonces » se persiste ; la clé était jetée. */
    public function test_agency_admin_persists_moderation_required(): void
    {
        $agency = Agency::factory()->create(['moderation_required' => false]);
        $admin = User::factory()->withTwoFactor()->create();
        $this->materializeRoleProfile($admin, 'agency_admin', $agency);
        $agent = User::factory()->create();
        $this->materializeRoleProfile($agent, 'agent', $agency);

        $this->actingAsApi($agent);
        $this->patchJson("/api/agencies/{$agency->id}", ['moderation_required' => true])->assertForbidden();
        $this->assertFalse($agency->refresh()->moderation_required);

        $this->actingAsApi($admin);
        $this->patchJson("/api/agencies/{$agency->id}", ['moderation_required' => 'oui'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('moderation_required');
        $this->patchJson("/api/agencies/{$agency->id}", ['moderation_required' => true])
            ->assertOk()
            ->assertJsonPath('data.moderation_required', true);
        $this->assertTrue($agency->refresh()->moderation_required);
    }

    /**
     * TCK-686 (P15.03) — une agence `individual` n'a pas de file de modération (la page exige une
     * agence `standard`) : activer la modération y bloquerait toute publication. Refusé en 422 ;
     * `false` reste accepté.
     */
    public function test_individual_agency_cannot_enable_moderation(): void
    {
        $agency = Agency::factory()->individual()->create(['moderation_required' => false]);
        $admin = User::factory()->withTwoFactor()->create();
        $this->materializeRoleProfile($admin, 'agency_admin', $agency);

        $this->actingAsApi($admin);
        $this->patchJson("/api/agencies/{$agency->id}", ['moderation_required' => true])
            ->assertStatus(422)
            ->assertJsonValidationErrors('moderation_required');
        $this->assertFalse($agency->refresh()->moderation_required);

        $this->patchJson("/api/agencies/{$agency->id}", ['moderation_required' => false])
            ->assertOk()
            ->assertJsonPath('data.moderation_required', false);
    }

    public function test_primary_admin_can_show_agency(): void
    {
        $admin = User::factory()->create();
        $agency = Agency::factory()->create(['primary_admin_id' => $admin->id]);

        Sanctum::actingAs($admin);

        $this->getJson("/api/agencies/{$agency->id}")
            ->assertOk()
            ->assertJsonPath('data.id', $agency->id);
    }
}
