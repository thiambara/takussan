<?php

namespace Tests\Feature\Auth\TwoFactor;

use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3684 (P317.01 ; ADR-0031, amendement du 2026-12-25, « citer un client… », point 7) — affecter un rôle exige l'espace
 * ouvert de l'agence du profil visé. `PATCH /api/profiles/{p}/agency-role` n'a pas de `{agency}` : `RequireTwoFactor` y juge
 * l'espace que l'appelant choisit par en-tête. Depuis une seconde agence qui n'impose rien, un compte sans second facteur
 * changeait le rôle d'un membre de celle qui l'impose (200).
 */
class AffectationDepuisUnAutreEspaceTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $stricte;

    private Agency $libre;

    private User $acteur;

    private AgentProfile $dansLaStricte;

    private AgentProfile $dansLaLibre;

    protected function setUp(): void
    {
        parent::setUp();
        $this->stricte = Agency::factory()->create(['settings' => ['require_team_two_factor' => true]]);
        $this->libre = Agency::factory()->create();

        $this->acteur = $this->agentWith($this->stricte, Capability::TeamAssignRole);
        $this->dansLaStricte = $this->acteur->agentProfiles()->sole();
        $modele = $this->agentWith($this->libre, Capability::TeamAssignRole)->agentProfiles()->sole();
        $this->dansLaLibre = AgentProfile::factory()->create([
            'user_id' => $this->acteur->id, 'agency_id' => $this->libre->id, 'agency_role_id' => $modele->agency_role_id,
        ]);
    }

    public function test_depuis_l_espace_d_une_autre_agence_le_role_ne_change_pas(): void
    {
        [$membre, $role] = $this->membreEtRole($this->stricte);
        $avant = $membre->agency_role_id;

        $this->affecter($this->dansLaLibre, $membre, $role)->assertNotFound();

        $this->assertSame($avant, $membre->fresh()->agency_role_id);
    }

    /** Le second facteur ne rend pas l'espace indifférent : la règle est celle de l'espace, non celle du facteur. */
    public function test_avec_second_facteur_l_autre_espace_reste_refuse(): void
    {
        $this->activerLeSecondFacteur();
        [$membre, $role] = $this->membreEtRole($this->stricte);

        $this->affecter($this->dansLaLibre, $membre, $role)->assertNotFound();
        $this->assertNotSame($role->id, $membre->fresh()->agency_role_id);
    }

    public function test_depuis_son_espace_l_agence_stricte_demande_le_second_facteur_puis_accepte(): void
    {
        [$membre, $role] = $this->membreEtRole($this->stricte);

        $this->affecter($this->dansLaStricte, $membre, $role)
            ->assertForbidden()->assertJsonPath('code', 'two_factor_required');

        $this->activerLeSecondFacteur();
        $this->affecter($this->dansLaStricte, $membre, $role)->assertOk();
        $this->assertSame($role->id, $membre->fresh()->agency_role_id);
    }

    public function test_depuis_son_espace_l_agence_libre_accepte_sans_second_facteur(): void
    {
        [$membre, $role] = $this->membreEtRole($this->libre);

        $this->affecter($this->dansLaLibre, $membre, $role)->assertOk();
        $this->assertSame($role->id, $membre->fresh()->agency_role_id);
    }

    /** @return array{0: AgentProfile, 1: AgencyRole} */
    private function membreEtRole(Agency $agency): array
    {
        return [
            AgentProfile::factory()->create(['agency_id' => $agency->id]),
            AgencyRole::factory()->ofType(AgencyRoleBaseType::Agent)
                ->withCapabilities([Capability::PropertiesCreate])->create(['agency_id' => $agency->id]),
        ];
    }

    private function activerLeSecondFacteur(): void
    {
        $avec = User::factory()->withTwoFactor()->make();
        $this->acteur->forceFill($avec->only(['two_factor_enabled', 'two_factor_secret']))->save();
        $this->acteur = $this->acteur->fresh();
    }

    private function affecter(AgentProfile $espace, AgentProfile $membre, AgencyRole $role): TestResponse
    {
        return $this->actingAsApi($this->acteur)
            ->withHeaders(['X-Active-Profile-Hint' => "agent:{$espace->id}"])
            ->patchJson("/api/profiles/{$membre->id}/agency-role", ['profile_type' => 'agent', 'agency_role_id' => $role->id]);
    }
}
