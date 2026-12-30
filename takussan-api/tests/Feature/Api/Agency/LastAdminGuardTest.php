<?php

namespace Tests\Feature\Api\Agency;

use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\AgencyRoleCapability;
use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Enums\UserStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Membership\AgencyRoleCapabilityCache;
use App\Services\Membership\AgencyRoleService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;

/**
 * TCK-279 AC10 — règle « last admin ».
 *
 * Le dernier administrateur d'une agence ne peut pas être réaffecté à un
 * rôle qui lui retire `team.assign_role` : plus personne ne pourrait l'en
 * sortir depuis l'API, et l'agence deviendrait ingérable sans intervention
 * en base.
 *
 * TCK-3437 (P291.02) — la même règle vaut pour l'autre voie : décocher la capacité sur le rôle
 * qu'il porte.
 */
class LastAdminGuardTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private User $admin;

    private AgencyAdminProfile $adminProfile;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->admin = User::factory()->withTwoFactor()->create();
        $this->adminProfile = AgencyAdminProfile::factory()->create([
            'user_id' => $this->admin->id,
            'agency_id' => $this->agency->id,
        ]);
        // TCK-3507 (P291.05) — nul ne touche à son propre rôle ni à sa propre affectation, sauf l'administrateur
        // principal : c'est lui que cette règle retient encore quand il agit sur lui-même.
        $this->agency->update(['primary_admin_id' => $this->admin->id]);
    }

    private function toothlessAdminRole(): AgencyRole
    {
        return AgencyRole::factory()
            ->ofType(AgencyRoleBaseType::AgencyAdmin)
            ->withCapabilities([Capability::AgencyUpdate])
            ->create(['agency_id' => $this->agency->id]);
    }

    public function test_ac10_the_last_admin_cannot_drop_assign_role(): void
    {
        $target = $this->toothlessAdminRole();
        $before = $this->adminProfile->agency_role_id;

        $this->actingAsApi($this->admin);

        $response = $this->apiPatch("/api/profiles/{$this->adminProfile->id}/agency-role", [
            'profile_type' => AgencyRoleBaseType::AgencyAdmin->value,
            'agency_role_id' => $target->id,
        ]);

        $response->assertStatus(422)->assertJsonValidationErrors('agency_role_id');
        // TCK-588 — le message suit la langue de la requête ; il n'est plus du français en dur.
        $this->assertSame(
            __('errors.agency_role.last_administrator'),
            $response->json('errors.agency_role_id.0'),
        );
        $this->assertSame($before, $this->adminProfile->fresh()->agency_role_id);
    }

    public function test_a_second_admin_who_keeps_the_capability_unblocks_it(): void
    {
        AgencyAdminProfile::factory()->create([
            'user_id' => User::factory()->create()->id,
            'agency_id' => $this->agency->id,
        ]);

        $target = $this->toothlessAdminRole();

        $this->actingAsApi($this->admin);

        $this->apiPatch("/api/profiles/{$this->adminProfile->id}/agency-role", [
            'profile_type' => AgencyRoleBaseType::AgencyAdmin->value,
            'agency_role_id' => $target->id,
        ])->assertOk();

        $this->assertSame($target->id, $this->adminProfile->fresh()->agency_role_id);
    }

    /**
     * Le survivant doit **garder** la capacité, pas seulement exister. Un
     * second admin lui aussi privé de `team.assign_role` ne débloque rien —
     * c'est le cas qu'un simple `count() > 1` raterait.
     */
    public function test_a_second_admin_without_the_capability_does_not_unblock_it(): void
    {
        $toothless = $this->toothlessAdminRole();

        AgencyAdminProfile::factory()->create([
            'user_id' => User::factory()->create()->id,
            'agency_id' => $this->agency->id,
            'agency_role_id' => $toothless->id,
        ]);

        $this->actingAsApi($this->admin);

        $this->apiPatch("/api/profiles/{$this->adminProfile->id}/agency-role", [
            'profile_type' => AgencyRoleBaseType::AgencyAdmin->value,
            'agency_role_id' => $toothless->id,
        ])->assertStatus(422)->assertJsonValidationErrors('agency_role_id');
    }

    /**
     * L'admin d'une AUTRE agence ne compte pas comme survivant : la règle se
     * juge dans la frontière d'isolation, l'agence.
     */
    public function test_an_admin_of_another_agency_does_not_count(): void
    {
        $other = Agency::factory()->create();
        AgencyAdminProfile::factory()->create([
            'user_id' => User::factory()->create()->id,
            'agency_id' => $other->id,
        ]);

        $target = $this->toothlessAdminRole();

        $this->actingAsApi($this->admin);

        $this->apiPatch("/api/profiles/{$this->adminProfile->id}/agency-role", [
            'profile_type' => AgencyRoleBaseType::AgencyAdmin->value,
            'agency_role_id' => $target->id,
        ])->assertStatus(422);
    }

    /**
     * La règle ne concerne QUE les profils d'administration : un agent qu'on
     * dégrade ne rend personne prisonnier.
     */
    public function test_the_rule_does_not_apply_to_agent_profiles(): void
    {
        $agent = User::factory()->create();
        $profile = AgentProfile::factory()->create([
            'user_id' => $agent->id,
            'agency_id' => $this->agency->id,
        ]);

        $target = AgencyRole::factory()
            ->ofType(AgencyRoleBaseType::Agent)
            ->create(['agency_id' => $this->agency->id]);

        $this->actingAsApi($this->admin);

        $this->apiPatch("/api/profiles/{$profile->id}/agency-role", [
            'profile_type' => AgencyRoleBaseType::Agent->value,
            'agency_role_id' => $target->id,
        ])->assertOk();
    }

    /**
     * TCK-3669 (P313.09) — ce que le rôle visé accorde se lit en base : le cache n'est purgé qu'après le
     * commit de l'écriture qui vient de lui retirer la gestion des rôles.
     */
    public function test_tck3669_a_stale_cache_does_not_let_the_last_admin_out(): void
    {
        $target = AgencyRole::factory()
            ->ofType(AgencyRoleBaseType::AgencyAdmin)
            ->withCapabilities([Capability::TeamAssignRole])
            ->create(['agency_id' => $this->agency->id]);
        $this->assertTrue(app(AgencyRoleCapabilityCache::class)->allows($target->id, Capability::TeamAssignRole));
        AgencyRoleCapability::query()->where('agency_role_id', $target->id)->delete();

        $this->actingAsApi($this->admin);

        $this->apiPatch("/api/profiles/{$this->adminProfile->id}/agency-role", [
            'profile_type' => AgencyRoleBaseType::AgencyAdmin->value,
            'agency_role_id' => $target->id,
        ])->assertStatus(422)->assertJsonValidationErrors('agency_role_id');
    }

    /** Le rôle personnalisé que porte l'admin du test, avec la gestion des rôles. */
    private function customRoleOfTheAdmin(): AgencyRole
    {
        $role = AgencyRole::factory()
            ->ofType(AgencyRoleBaseType::AgencyAdmin)
            ->withCapabilities([Capability::AgencyUpdate, Capability::TeamAssignRole, Capability::RolesEditCustom])
            ->create(['agency_id' => $this->agency->id]);
        $this->adminProfile->update(['agency_role_id' => $role->id]);

        return $role;
    }

    /** @param  list<Capability>  $capabilities */
    private function putCapabilities(AgencyRole $role, array $capabilities): TestResponse
    {
        $this->actingAsApi($this->admin);

        return $this->apiPut("/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities", [
            'capabilities' => array_map(static fn (Capability $c): string => $c->value, $capabilities),
        ]);
    }

    /** TCK-3437 AC1 — même refus, même message que la réaffectation, et rien n'est écrit. */
    public function test_tck3437_the_last_admin_cannot_uncheck_assign_role_on_its_own_role(): void
    {
        $role = $this->customRoleOfTheAdmin();

        $response = $this->putCapabilities($role, [Capability::AgencyUpdate]);

        $response->assertStatus(422)->assertJsonValidationErrors('capabilities');
        $this->assertSame(__('errors.agency_role.last_administrator'), $response->json('errors.capabilities.0'));
        $this->assertEqualsCanonicalizing(
            [Capability::AgencyUpdate, Capability::TeamAssignRole, Capability::RolesEditCustom],
            $role->fresh()->capabilityEnums()->all(),
        );
        $this->apiGet("/api/agencies/{$this->agency->id}/roles")->assertOk();
    }

    /** TCK-3437 AC2 — tous les porteurs du rôle la perdent ensemble : un collègue au même rôle ne sauve rien. */
    public function test_tck3437_a_second_admin_on_the_same_role_does_not_unblock_it(): void
    {
        $role = $this->customRoleOfTheAdmin();
        AgencyAdminProfile::factory()->create([
            'user_id' => User::factory()->create()->id,
            'agency_id' => $this->agency->id,
            'agency_role_id' => $role->id,
        ]);
        AgencyAdminProfile::factory()->create(['user_id' => User::factory()->create()->id]);

        $this->putCapabilities($role, [Capability::AgencyUpdate])
            ->assertStatus(422)->assertJsonValidationErrors('capabilities');
    }

    /** TCK-3437 AC3 — un autre admin la tient par un autre rôle : l'écriture passe. */
    public function test_tck3437_an_admin_on_another_role_who_keeps_it_unblocks_it(): void
    {
        $role = $this->customRoleOfTheAdmin();
        AgencyAdminProfile::factory()->create([
            'user_id' => User::factory()->create()->id,
            'agency_id' => $this->agency->id,
        ]);

        $this->putCapabilities($role, [Capability::AgencyUpdate])->assertOk();

        $this->assertSame([Capability::AgencyUpdate], $role->fresh()->capabilityEnums()->all());
    }

    /** @return array<string, array{string}> */
    public static function autresAdminsNonJoignables(): array
    {
        return ['suspendu dans l’agence' => ['suspendu'], 'bloqué par la plateforme' => ['bloque']];
    }

    /**
     * P313.07 (TCK-3721 ; ADR-0031, amendement du 2026-12-25, point 6) — un admin suspendu ou bloqué porte la capacité
     * sans pouvoir l'exercer : il ne garde pas la main, sur aucune des deux voies.
     */
    #[DataProvider('autresAdminsNonJoignables')]
    public function test_tck3721_a_second_admin_who_cannot_act_does_not_unblock_it(string $etat): void
    {
        $autre = AgencyAdminProfile::factory()->create([
            'user_id' => User::factory()->create()->id,
            'agency_id' => $this->agency->id,
        ]);
        $etat === 'suspendu'
            ? $autre->update(['status' => AgencyAdminProfileStatus::Suspended])
            : $autre->user->forceFill(['status' => UserStatus::Blocked])->save();
        $role = $this->customRoleOfTheAdmin();

        $this->putCapabilities($role, [Capability::AgencyUpdate])
            ->assertStatus(422)->assertJsonValidationErrors('capabilities');
        // P330.07 — la même règle quand la capacité se retire par différence.
        $this->apiPut("/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities", ['remove_capabilities' => [Capability::TeamAssignRole->value]])
            ->assertStatus(422)->assertJsonValidationErrors('capabilities');
        $this->apiPatch("/api/profiles/{$this->adminProfile->id}/agency-role", [
            'profile_type' => AgencyRoleBaseType::AgencyAdmin->value,
            'agency_role_id' => $this->toothlessAdminRole()->id,
        ])->assertStatus(422)->assertJsonValidationErrors('agency_role_id');

        $this->assertSame($role->id, $this->adminProfile->fresh()->agency_role_id);
        $this->assertTrue($role->fresh()->capabilityEnums()->contains(Capability::TeamAssignRole));
    }

    /** TCK-3437 AC4 — la règle ne ferme que ce geste-là : le reste des capacités se modifie librement. */
    public function test_tck3437_writes_that_leave_nobody_stranded_stay_open(): void
    {
        $role = $this->customRoleOfTheAdmin();

        // Le dernier admin retire autre chose que la gestion des rôles.
        $this->putCapabilities($role, [Capability::TeamAssignRole, Capability::RolesEditCustom])->assertOk();

        // Un rôle porté, qui n'avait pas la capacité, se modifie même si personne d'autre ne la tient.
        $toothless = $this->toothlessAdminRole();
        $this->adminProfile->update(['agency_role_id' => $toothless->id]);
        app(AgencyRoleService::class)->replaceCapabilities($toothless, [Capability::PropertiesCreate]);
        $this->assertSame([Capability::PropertiesCreate], $toothless->fresh()->capabilityEnums()->all());

        // Un rôle que personne ne porte perd la capacité : elle ne servait à personne.
        $unused = AgencyRole::factory()
            ->ofType(AgencyRoleBaseType::AgencyAdmin)
            ->withCapabilities([Capability::TeamAssignRole])
            ->create(['agency_id' => $this->agency->id]);
        app(AgencyRoleService::class)->replaceCapabilities($unused, []);
        $this->assertSame([], $unused->fresh()->capabilityEnums()->all());
    }
}
