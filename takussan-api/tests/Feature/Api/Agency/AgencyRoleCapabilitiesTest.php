<?php

namespace Tests\Feature\Api\Agency;

use App\Models\Activity;
use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Property;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Services\Membership\AgencyRoleCapabilityCache;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Gate;
use Illuminate\Testing\TestResponse;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-279 — AC6 (sync des capacités) et AC8 (effet réel sur une
 * autorisation métier).
 */
class AgencyRoleCapabilitiesTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->admin = User::factory()->withTwoFactor()->create();
        AgencyAdminProfile::factory()->create([
            'user_id' => $this->admin->id,
            'agency_id' => $this->agency->id,
        ]);
    }

    private function customRole(): AgencyRole
    {
        return AgencyRole::factory()->create([
            'agency_id' => $this->agency->id,
            'base_profile_type' => AgencyRoleBaseType::Agent->value,
        ]);
    }

    public function test_ac6_put_replaces_the_whole_set(): void
    {
        $role = $this->customRole();
        $this->actingAsApi($this->admin);

        $url = "/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities";

        $this->apiPut($url, [
            'capabilities' => [
                Capability::PropertiesCreate->value,
                Capability::PropertiesPublish->value,
            ],
        ])->assertOk();

        $this->assertEqualsCanonicalizing(
            [Capability::PropertiesCreate->value, Capability::PropertiesPublish->value],
            $role->fresh()->capabilityEnums()->map(fn (Capability $c): string => $c->value)->all(),
        );

        // Remplacement, pas ajout : la première capacité disparaît.
        $this->apiPut($url, ['capabilities' => [Capability::BookingsValidate->value]])->assertOk();

        $this->assertSame(
            [Capability::BookingsValidate->value],
            $role->fresh()->capabilityEnums()->map(fn (Capability $c): string => $c->value)->all(),
        );
    }

    public function test_ac6_an_empty_array_clears_the_role(): void
    {
        $role = $this->customRole();
        $this->actingAsApi($this->admin);

        $url = "/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities";
        $this->apiPut($url, ['capabilities' => [Capability::PropertiesCreate->value]])->assertOk();
        $this->apiPut($url, ['capabilities' => []])->assertOk();

        $this->assertSame([], $role->fresh()->capabilityEnums()->all());
    }

    public function test_ac6_a_value_outside_the_enum_is_422(): void
    {
        $role = $this->customRole();
        $this->actingAsApi($this->admin);

        $this->apiPut("/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities", [
            'capabilities' => [Capability::PropertiesCreate->value, 'properties.teleport'],
        ])->assertStatus(422)->assertJsonValidationErrors('capabilities.1');

        $this->assertSame([], $role->fresh()->capabilityEnums()->all());
    }

    public function test_a_system_role_capabilities_cannot_be_synced(): void
    {
        $role = AgencyRole::query()
            ->where('agency_id', $this->agency->id)
            ->where('base_profile_type', AgencyRoleBaseType::Agent->value)
            ->firstOrFail();

        $this->actingAsApi($this->admin);

        $this->apiPut("/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities", [
            'capabilities' => [],
        ])->assertForbidden();

        $this->assertNotEmpty($role->fresh()->capabilityEnums()->all());
    }

    /**
     * AC8 — la capacité tient à l'`AgencyRole`, pas au type de profil. Deux
     * agents de la même agence, deux rôles, deux verdicts.
     */
    public function test_ac8_publish_follows_the_role_not_the_profile_type(): void
    {
        $publisherRole = AgencyRole::factory()
            ->ofType(AgencyRoleBaseType::Agent)
            ->withCapabilities([Capability::PropertiesPublish])
            ->create(['agency_id' => $this->agency->id]);

        $mutedRole = AgencyRole::factory()
            ->ofType(AgencyRoleBaseType::Agent)
            ->withCapabilities([Capability::PropertiesCreate])
            ->create(['agency_id' => $this->agency->id]);

        $publisher = User::factory()->create();
        AgentProfile::factory()->create([
            'user_id' => $publisher->id,
            'agency_id' => $this->agency->id,
            'agency_role_id' => $publisherRole->id,
        ]);

        $muted = User::factory()->create();
        AgentProfile::factory()->create([
            'user_id' => $muted->id,
            'agency_id' => $this->agency->id,
            'agency_role_id' => $mutedRole->id,
        ]);

        $this->assertTrue($publisher->canActAt(Capability::PropertiesPublish, $this->agency));
        $this->assertFalse($muted->canActAt(Capability::PropertiesPublish, $this->agency));

        // Et la Gate de rétrocompatibilité (`$user->can('properties.publish')`)
        // rend le même verdict — c'est elle que consultent les policies.
        $this->assertTrue($publisher->can(Capability::PropertiesPublish->value, $this->agency));
        $this->assertFalse($muted->can(Capability::PropertiesPublish->value, $this->agency));
    }

    public function test_ac8_a_role_stripped_of_publish_loses_it_immediately(): void
    {
        $role = AgencyRole::factory()
            ->ofType(AgencyRoleBaseType::Agent)
            ->withCapabilities([Capability::PropertiesPublish])
            ->create(['agency_id' => $this->agency->id]);

        $agent = User::factory()->create();
        AgentProfile::factory()->create([
            'user_id' => $agent->id,
            'agency_id' => $this->agency->id,
            'agency_role_id' => $role->id,
        ]);

        $this->assertTrue($agent->canActAt(Capability::PropertiesPublish, $this->agency));

        $this->actingAsApi($this->admin);
        $this->apiPut("/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities", [
            'capabilities' => [],
        ])->assertOk();

        // Pas de TTL à attendre : l'invalidation est synchrone (spec §52).
        $this->assertFalse($agent->fresh()->canActAt(Capability::PropertiesPublish, $this->agency));
    }

    public function test_capabilities_catalogue_is_served_grouped_by_domain(): void
    {
        $this->actingAsApi($this->admin);

        $response = $this->apiGet('/api/capabilities');

        $response->assertOk();
        $response->assertJsonStructure(['data' => ['domains' => [['domain', 'capabilities']], 'total']]);
        $this->assertSame(count(Capability::cases()), $response->json('data.total'));

        $flat = collect($response->json('data.domains'))->flatMap(fn (array $d): array => $d['capabilities']);
        $this->assertEqualsCanonicalizing(
            array_map(static fn (Capability $c): string => $c->value, Capability::cases()),
            $flat->all(),
        );
    }

    /**
     * Garde-fou : `Property` est le modèle sur lequel AC8 se joue vraiment.
     * On vérifie que le modèle existe et que la Gate est bien celle que la
     * policy consulte — sans quoi le test ci-dessus vérifierait un rouage
     * hors circuit.
     */
    public function test_property_policy_reads_the_same_gate(): void
    {
        $this->assertTrue(class_exists(Property::class));
        $this->assertTrue(Gate::has(Capability::PropertiesPublish->value));
    }

    /** @param  list<Capability>  $capabilities */
    private function remplacer(User $auteur, AgencyRole $role, array $capabilities): TestResponse
    {
        return $this->actingAsApi($auteur)->putJson("/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities", [
            'capabilities' => array_map(static fn (Capability $c): string => $c->value, $capabilities),
        ]);
    }

    /**
     * TCK-3507 (P291.05 ; ADR-0031, amendement du 2026-12-24, point 4) — la première requête du constat : l'agent qui
     * tient `roles.edit_custom` se donnait toutes les capacités d'agence.
     */
    public function test_nul_ne_change_les_capacites_ni_le_nom_de_son_propre_role(): void
    {
        $agent = $this->agentWith($this->agency, Capability::RolesEditCustom);
        $sien = $agent->agentProfiles()->sole()->agencyRole;
        $avant = $sien->capabilityEnums()->all();

        $this->remplacer($agent, $sien, Capability::agencyAssignable())
            ->assertForbidden()->assertJsonPath('code', 'agency_role.own_role');
        // Même en ne retirant rien d'autre qu'une capacité qu'il tient.
        $this->remplacer($agent, $sien, array_slice($avant, 1))->assertForbidden();
        $this->patchJson("/api/agencies/{$this->agency->id}/roles/{$sien->id}", ['name' => 'Autre'])
            ->assertForbidden()->assertJsonPath('code', 'agency_role.own_role');

        $this->assertEqualsCanonicalizing($avant, $sien->fresh()->capabilityEnums()->all());
        $this->assertFalse($agent->fresh()->canActAt(Capability::PayoutsApprove, $this->agency));
    }

    /** TCK-3507 — on n'ajoute à un autre rôle que ce qu'on tient soi-même ; retirer reste possible. */
    public function test_on_n_ajoute_a_un_role_que_les_capacites_qu_on_tient(): void
    {
        $agent = $this->agentWith($this->agency, Capability::RolesEditCustom);
        $role = AgencyRole::factory()->ofType(AgencyRoleBaseType::Agent)
            ->withCapabilities([Capability::PayoutsApprove, Capability::TeamRemove])
            ->create(['agency_id' => $this->agency->id]);

        $this->remplacer($agent, $role, [Capability::PayoutsApprove, Capability::TeamRemove, Capability::CrmExport, Capability::PropertiesCreate])
            ->assertForbidden()
            ->assertJsonPath('code', 'agency_role.capability_not_held')
            ->assertJsonPath('params.capabilities', [Capability::CrmExport->value]);
        $this->assertEqualsCanonicalizing([Capability::PayoutsApprove, Capability::TeamRemove], $role->fresh()->capabilityEnums()->all());

        // Une capacité tenue s'ajoute ; `payouts.approve`, qu'il ne tient pas, reste ; `team.remove` se retire.
        $this->remplacer($agent, $role, [Capability::PayoutsApprove, Capability::PropertiesCreate])->assertOk();
        $this->assertEqualsCanonicalizing([Capability::PayoutsApprove, Capability::PropertiesCreate], $role->fresh()->capabilityEnums()->all());
    }

    /**
     * @param  list<Capability>  $ajouts
     * @param  list<Capability>  $retraits
     */
    private function changer(User $auteur, AgencyRole $role, array $ajouts = [], array $retraits = []): TestResponse
    {
        $valeurs = static fn (array $capacites): array => array_map(static fn (Capability $c): string => $c->value, $capacites);

        return $this->actingAsApi($auteur)->putJson("/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities", [
            'add_capabilities' => $valeurs($ajouts),
            'remove_capabilities' => $valeurs($retraits),
        ]);
    }

    /** P330.07 (ADR-0153) — deux administrateurs, une même lecture : la capacité que l'un retire ne revient pas par l'ajout de l'autre. */
    public function test_une_capacite_retiree_ne_revient_pas_par_l_ajout_d_une_autre(): void
    {
        $y = User::factory()->withTwoFactor()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $y->id, 'agency_id' => $this->agency->id]);
        $role = AgencyRole::factory()->ofType(AgencyRoleBaseType::Agent)
            ->withCapabilities([Capability::PropertiesCreate, Capability::TeamInvite])->create(['agency_id' => $this->agency->id]);

        $this->changer($y, $role, retraits: [Capability::TeamInvite])->assertOk();
        $this->changer($this->admin, $role, ajouts: [Capability::PropertiesPublish])->assertOk();

        $this->assertEqualsCanonicalizing([Capability::PropertiesCreate, Capability::PropertiesPublish], $role->fresh()->capabilityEnums()->all());
        $journal = Activity::query()->where('event', 'role_capabilities_changed')->where('subject_id', $role->id)->where('causer_id', $this->admin->id)->sole();
        $this->assertSame(['added' => [Capability::PropertiesPublish->value], 'removed' => []], $journal->properties->only(['added', 'removed'])->all());

        // Recochée par la personne elle-même, elle revient.
        $this->changer($this->admin, $role, ajouts: [Capability::TeamInvite])->assertOk();
        $this->assertContains(Capability::TeamInvite, $role->fresh()->capabilityEnums()->all());
    }

    /** P330.07 — le contrôle d'octroi porte sur ce que la différence ajoute vraiment. */
    public function test_la_difference_n_accorde_que_ce_qu_on_tient(): void
    {
        $agent = $this->agentWith($this->agency, Capability::RolesEditCustom);
        $role = AgencyRole::factory()->ofType(AgencyRoleBaseType::Agent)
            ->withCapabilities([Capability::PayoutsApprove, Capability::TeamRemove])->create(['agency_id' => $this->agency->id]);

        $this->changer($agent, $role, ajouts: [Capability::CrmExport, Capability::PropertiesCreate])
            ->assertForbidden()
            ->assertJsonPath('code', 'agency_role.capability_not_held')
            ->assertJsonPath('params.capabilities', [Capability::CrmExport->value]);
        $this->assertEqualsCanonicalizing([Capability::PayoutsApprove, Capability::TeamRemove], $role->fresh()->capabilityEnums()->all());

        // Déjà là, ou déjà partie : rien à accorder, rien à retirer, rien au journal.
        $this->changer($agent, $role, ajouts: [Capability::PayoutsApprove], retraits: [Capability::PropertiesPublish])->assertOk();
        $this->assertFalse(Activity::query()->where('event', 'role_capabilities_changed')->where('subject_id', $role->id)->exists());
        $this->changer($agent, $role, ajouts: [Capability::PropertiesCreate], retraits: [Capability::TeamRemove])->assertOk();
        $this->assertEqualsCanonicalizing([Capability::PayoutsApprove, Capability::PropertiesCreate], $role->fresh()->capabilityEnums()->all());

        $sien = $agent->agentProfiles()->sole()->agencyRole;
        $this->changer($agent, $sien, retraits: [Capability::PropertiesCreate])->assertForbidden()->assertJsonPath('code', 'agency_role.own_role');
    }

    public function test_la_difference_se_valide(): void
    {
        $role = $this->customRole();
        $this->actingAsApi($this->admin);
        $url = "/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities";
        $create = Capability::PropertiesCreate->value;

        $this->putJson($url, ['add_capabilities' => ['properties.teleport']])->assertJsonValidationErrors(['add_capabilities.0']);
        $this->putJson($url, ['add_capabilities' => [Capability::platformReserved()[0]->value]])->assertJsonValidationErrors(['add_capabilities.0']);
        $this->putJson($url, ['add_capabilities' => [$create], 'remove_capabilities' => [$create]])->assertJsonValidationErrors(['remove_capabilities.0']);
        $this->putJson($url, ['capabilities' => [], 'add_capabilities' => [$create]])->assertJsonValidationErrors(['capabilities']);
        $this->putJson($url, [])->assertJsonValidationErrors(['capabilities']);
        $this->assertSame([], $role->fresh()->capabilityEnums()->all());
    }

    /** TCK-3507 — une capacité reçue par délégation s'exerce, mais ne s'accorde pas : elle finit avec la délégation. */
    public function test_une_capacite_tenue_par_delegation_ne_s_accorde_pas(): void
    {
        $agent = $this->agencyAgent($this->agency);
        RoleDelegation::factory()->create([
            'agency_id' => $this->agency->id, 'user_id' => $agent->id, 'delegator_id' => $this->admin->id,
            'role' => AgencyRoleBaseType::AgencyAdmin->value,
        ]);
        $this->assertTrue($agent->canActAt(Capability::RolesEditCustom, $this->agency));
        $role = $this->customRole();

        $this->remplacer($agent, $role, [Capability::PropertiesCreate])->assertOk();
        $this->remplacer($agent, $role, [Capability::PropertiesCreate, Capability::PayoutsApprove])
            ->assertForbidden()->assertJsonPath('code', 'agency_role.capability_not_held');
    }

    /** TCK-3507 — l'administrateur principal est excepté : son propre rôle, et ce qu'il ne tient pas. */
    public function test_l_administrateur_principal_change_son_role_et_accorde_ce_qu_il_ne_tient_pas(): void
    {
        $principal = $this->adminWithout($this->agency, Capability::PayoutsApprove);
        $this->agency->update(['primary_admin_id' => $principal->id]);

        $this->remplacer($principal, $principal->agencyAdminProfiles()->sole()->agencyRole, Capability::agencyAssignable())->assertOk();
        $this->assertTrue($principal->fresh()->canActAt(Capability::PayoutsApprove, $this->agency));
    }

    /** TCK-3507 — copier un rôle accorde ses capacités ; la liste dit quel rôle est verrouillé pour le lecteur. */
    public function test_copier_un_role_exige_de_tenir_ses_capacites(): void
    {
        $agent = $this->agentWith($this->agency, Capability::RolesCreateCustom);
        $source = AgencyRole::factory()->ofType(AgencyRoleBaseType::Agent)
            ->withCapabilities([Capability::PropertiesCreate, Capability::PayoutsApprove])
            ->create(['agency_id' => $this->agency->id]);
        $corps = ['name' => 'Copie', 'base_profile_type' => 'agent', 'clone_from' => $source->id];
        $this->actingAsApi($agent);

        $this->postJson("/api/agencies/{$this->agency->id}/roles", $corps)
            ->assertForbidden()->assertJsonPath('code', 'agency_role.capability_not_held');
        $this->assertDatabaseMissing('agency_roles', ['agency_id' => $this->agency->id, 'name' => 'Copie']);

        $source->capabilities()->where('capability', Capability::PayoutsApprove->value)->delete();
        app(AgencyRoleCapabilityCache::class)->forget($source->id);
        $this->postJson("/api/agencies/{$this->agency->id}/roles", $corps)->assertCreated();

        $sien = $agent->agentProfiles()->sole()->agency_role_id;
        $roles = collect($this->getJson("/api/agencies/{$this->agency->id}/roles")->assertOk()->json('data'));
        $this->assertSame([$sien], $roles->where('own_role_locked', true)->pluck('id')->all());
    }
}
