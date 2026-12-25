<?php

namespace Tests\Feature\Team;

use App\Models\Agency;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Membership\ChangementDeRole;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3644 (P310.03) — deux routes changent le rôle d'un membre, `PUT /api/users/{u}/role` et
 * `PUT /api/agencies/{a}/members/{u}/role`, et une seule règle les juge : {@see ChangementDeRole}.
 *
 * Avant, la seconde rétrogradait l'administrateur principal et rendait un profil d'administrateur actif à un
 * agent suspendu. Chaque cas se joue par chaque porte et attend le même verdict, code compris.
 */
class DeuxPortesDuRoleTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agency);
    }

    /** @return array<string, array{string}> */
    public static function portes(): array
    {
        return ['la route du compte' => ['compte'], 'la route des membres' => ['membres']];
    }

    private function changer(string $porte, User $cible, string $role, ?User $auteur = null): TestResponse
    {
        return $this->actingAsApi($auteur ?? $this->admin)->putJson(
            $porte === 'compte'
                ? "/api/users/{$cible->id}/role"
                : "/api/agencies/{$this->agency->id}/members/{$cible->id}/role",
            ['role' => $role],
        );
    }

    #[DataProvider('portes')]
    public function test_l_administrateur_principal_garde_son_role(string $porte): void
    {
        $principal = $this->agencyAdmin($this->agency);
        $this->agency->update(['primary_admin_id' => $principal->id]);

        foreach (['agent', 'owner'] as $role) {
            $this->changer($porte, $principal, $role)
                ->assertStatus(422)->assertJsonPath('code', 'user.role_primary_admin');
        }

        $this->assertTrue($principal->fresh()->isAgencyAdminAt((int) $this->agency->id));
        $this->assertFalse($principal->fresh()->isAgentAt((int) $this->agency->id));
    }

    #[DataProvider('portes')]
    public function test_un_membre_suspendu_ne_change_pas_de_role(string $porte): void
    {
        $suspendu = User::factory()->create();
        AgentProfile::factory()->suspended()->create(['user_id' => $suspendu->id, 'agency_id' => $this->agency->id]);

        $this->changer($porte, $suspendu, 'agency_admin')
            ->assertStatus(422)->assertJsonPath('code', 'user.role_member_not_active');

        $this->assertDatabaseMissing('agency_admin_profiles', ['user_id' => $suspendu->id]);
        $this->assertSame(AgentProfileStatus::Suspended, AgentProfile::query()->where('user_id', $suspendu->id)->sole()->status);
    }

    #[DataProvider('portes')]
    public function test_nul_ne_change_son_propre_role(string $porte): void
    {
        $this->agencyAdmin($this->agency);

        $this->changer($porte, $this->admin, 'agent')
            ->assertStatus(422)->assertJsonPath('code', 'user.role_change_self');

        $this->assertTrue($this->admin->fresh()->isAgencyAdminAt((int) $this->agency->id));
    }

    /** L'auteur n'est pas admin de l'agence : il en est l'administrateur principal, sans profil d'administrateur. */
    #[DataProvider('portes')]
    public function test_le_dernier_administrateur_garde_son_role(string $porte): void
    {
        $principal = $this->agencyAgent($this->agency);
        $this->agency->update(['primary_admin_id' => $principal->id]);

        $this->changer($porte, $this->admin, 'agent', $principal)
            ->assertStatus(422)->assertJsonPath('code', 'user.role_last_admin');

        $this->assertSame(1, AgencyAdminProfile::query()->where('agency_id', $this->agency->id)->count());
    }

    /** Versant autorisé : sans lui, un service qui refuserait tout le monde rendrait ce fichier vert. */
    #[DataProvider('portes')]
    public function test_un_co_administrateur_actif_change_de_role(string $porte): void
    {
        $co = $this->agencyAdmin($this->agency);

        $this->changer($porte, $co, 'agent')->assertOk()->assertJsonPath('data.role', 'agent');

        $this->assertTrue($co->fresh()->isAgentAt((int) $this->agency->id));
        $this->assertFalse($co->fresh()->isAgencyAdminAt((int) $this->agency->id));
    }
}
