<?php

namespace Tests\Feature\Team;

use App\Models\Agency;
use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Enums\UserStatus;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Services\Membership\MembresJoignables;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * ADR-0031, amendement du 2026-12-25, point 6 — un membre ne compte parmi ceux qui restent que s'il est joignable :
 * profil actif, et compte qui peut ouvrir une session ({@see MembresJoignables}). La règle garde le dernier
 * administrateur, et le dernier membre qui gère les rôles.
 */
class DernierMembreJoignableTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    /** L'administrateur principal ; chaque test dit s'il est joignable. */
    private User $principal;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->principal = $this->agencyAdmin($this->agency);
        $this->admin = $this->agencyAdmin($this->agency);
        $this->agency->update(['primary_admin_id' => $this->principal->id]);
    }

    private function bloquer(User $user): void
    {
        $user->forceFill(['status' => UserStatus::Blocked])->save();
    }

    private function retirer(User $auteur, User $cible): TestResponse
    {
        return $this->actingAsApi($auteur)->deleteJson("/api/agencies/{$this->agency->id}/members/{$cible->id}");
    }

    private function changerLeRole(string $porte, User $auteur, User $cible, string $role = 'agent'): TestResponse
    {
        return $this->actingAsApi($auteur)->putJson($porte === 'compte'
            ? "/api/users/{$cible->id}/role"
            : "/api/agencies/{$this->agency->id}/members/{$cible->id}/role", ['role' => $role]);
    }

    /** @return array<string, array{string}> */
    public static function portes(): array
    {
        return ['la route du compte' => ['compte'], 'la route des membres' => ['membres']];
    }

    /** P313.01 (TCK-3719) — l'autre administrateur est bloqué par la plateforme, un troisième est suspendu dans l'agence. */
    public function test_le_dernier_administrateur_joignable_ne_se_retire_pas(): void
    {
        $this->bloquer($this->principal);
        $this->agencyAdmin($this->agency)->agencyAdminProfiles()->update(['status' => AgencyAdminProfileStatus::Suspended->value]);

        $this->retirer($this->admin, $this->admin)
            ->assertStatus(422)->assertJsonPath('code', 'agency_member.cannot_remove_last_admin');

        $this->assertTrue($this->admin->fresh()->isAgencyAdminAt((int) $this->agency->id));
    }

    /** TCK-4090 (P313.04) — l'autre a demandé l'effacement de son compte : à l'échéance, l'agence n'aurait plus d'administrateur. */
    public function test_un_administrateur_dont_l_effacement_est_demande_ne_compte_pas_parmi_ceux_qui_restent(): void
    {
        $this->principal->forceFill(['deletion_requested_at' => now()])->save();
        $this->retirer($this->admin, $this->admin)->assertStatus(422)->assertJsonPath('code', 'agency_member.cannot_remove_last_admin');

        $this->principal->forceFill(['deletion_requested_at' => null])->save();
        $this->retirer($this->admin, $this->admin)->assertSuccessful();
    }

    /** P313.01 (TCK-3719) — l'auteur est l'administrateur principal, sans profil d'administrateur : lui seul peut encore rétrograder. */
    #[DataProvider('portes')]
    public function test_le_dernier_administrateur_joignable_ne_se_retrograde_pas(string $porte): void
    {
        $this->bloquer($this->principal);
        $auteur = $this->agencyAgent($this->agency);
        $this->agency->update(['primary_admin_id' => $auteur->id]);

        $this->changerLeRole($porte, $auteur, $this->admin)
            ->assertStatus(422)->assertJsonPath('code', 'user.role_last_admin');

        $this->assertTrue($this->admin->fresh()->isAgencyAdminAt((int) $this->agency->id));
    }

    /** P313.01 (TCK-3719) — un compte `inactive` n'a pas encore servi, il n'est pas fermé : il compte. */
    public function test_un_autre_administrateur_au_compte_inactif_suffit(): void
    {
        $this->principal->forceFill(['status' => UserStatus::Inactive])->save();

        $this->retirer($this->admin, $this->admin)->assertOk();
    }

    /** @return array<string, array{string}> */
    public static function sorties(): array
    {
        return ['retrait' => ['retrait'], 'suspension' => ['suspension'], 'rétrogradation' => ['rétrogradation']];
    }

    private function sortir(string $sortie, User $auteur, User $cible): TestResponse
    {
        return match ($sortie) {
            'retrait' => $this->retirer($auteur, $cible),
            'suspension' => $this->actingAsApi($auteur)->postJson("/api/agencies/{$this->agency->id}/team/{$cible->id}/suspend"),
            'rétrogradation' => $this->changerLeRole('membres', $auteur, $cible),
        };
    }

    /**
     * L'agence où `$this->admin` est seul à tenir `team.assign_role` ; l'auteur rendu n'agit sur les rôles que par la
     * délégation que cet administrateur lui a accordée, qui tombe avec lui.
     */
    private function unSeulGestionnaireDesRoles(): User
    {
        $sansGestion = $this->adminWithout($this->agency, Capability::TeamAssignRole);
        $this->principal->agencyAdminProfiles()->update(['agency_role_id' => $sansGestion->agencyAdminProfiles()->value('agency_role_id')]);
        RoleDelegation::factory()->forRole('agency_admin')->create([
            'user_id' => $sansGestion->id, 'delegator_id' => $this->admin->id, 'agency_id' => $this->agency->id,
        ]);

        return $sansGestion;
    }

    /** P313.08 (TCK-3727) — sans administrateur principal joignable, plus personne n'attribuerait les rôles. */
    #[DataProvider('sorties')]
    public function test_le_dernier_gestionnaire_des_roles_ne_sort_pas(string $sortie): void
    {
        $auteur = $this->unSeulGestionnaireDesRoles();
        $this->bloquer($this->principal);

        $this->sortir($sortie, $auteur, $this->admin)
            ->assertStatus(422)->assertJsonPath('code', 'team.last_role_manager')
            ->assertJsonPath('message', __('errors.team.last_role_manager'));

        $this->assertTrue($this->admin->fresh()->canActAt(Capability::TeamAssignRole, $this->agency));
    }

    /** P313.08 (TCK-3727) — l'administrateur principal joignable change un rôle sans la capacité : il a une issue. */
    #[DataProvider('sorties')]
    public function test_le_dernier_gestionnaire_sort_si_le_principal_est_joignable(string $sortie): void
    {
        $this->sortir($sortie, $this->unSeulGestionnaireDesRoles(), $this->admin)->assertOk();

        $this->assertFalse($this->admin->fresh()->canActAt(Capability::TeamAssignRole, $this->agency));
    }

    /** P313.08 (TCK-3727) — un agent qui tient la capacité compte comme les autres : il est ce membre qui reste. */
    #[DataProvider('sorties')]
    public function test_un_autre_membre_qui_gere_les_roles_suffit(string $sortie): void
    {
        $auteur = $this->unSeulGestionnaireDesRoles();
        $this->bloquer($this->principal);
        $agent = $this->agentWith($this->agency, Capability::TeamAssignRole);

        $this->bloquer($agent);
        $this->sortir($sortie, $auteur, $this->admin)->assertStatus(422)->assertJsonPath('code', 'team.last_role_manager');

        $agent->forceFill(['status' => UserStatus::Active])->save();
        $this->sortir($sortie, $auteur, $this->admin)->assertOk();
    }

    /** P313.08 (TCK-3727) — un membre qui ne gère pas les rôles sort comme avant, et une réactivation n'est jamais retenue. */
    public function test_la_regle_ne_retient_que_qui_gere_les_roles(): void
    {
        $this->bloquer($this->principal);
        $agent = $this->agencyAgent($this->agency);

        $this->sortir('suspension', $this->admin, $agent)->assertOk();
        $this->actingAsApi($this->admin)->postJson("/api/agencies/{$this->agency->id}/team/{$agent->id}/reactivate")->assertOk();
        $this->sortir('retrait', $this->admin, $agent)->assertOk();
    }

    /** La règle s'écrit en PHP ({@see User::canOpenSession()}) et en SQL : les deux rendent le même verdict. */
    public function test_la_portee_sql_suit_can_open_session(): void
    {
        foreach (UserStatus::cases() as $statut) {
            $agence = Agency::factory()->create();
            $membre = $this->agencyAdmin($agence);
            $membre->forceFill(['status' => $statut])->save();

            $this->assertSame(
                $membre->canOpenSession(),
                MembresJoignables::profils(AgencyRoleBaseType::AgencyAdmin, (int) $agence->id)->exists(),
                $statut->value,
            );
        }

        $supprime = Agency::factory()->create();
        $this->agencyAdmin($supprime)->delete();
        $this->assertFalse(MembresJoignables::profils(AgencyRoleBaseType::AgencyAdmin, (int) $supprime->id)->exists());
    }
}
