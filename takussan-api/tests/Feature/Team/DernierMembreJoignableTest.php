<?php

namespace Tests\Feature\Team;

use App\Models\Agency;
use App\Models\Enums\AgencyAdminProfileStatus;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\UserStatus;
use App\Models\User;
use App\Services\Membership\MembresJoignables;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * ADR-0031, amendement du 2026-12-25, point 6 — un membre ne compte parmi ceux qui restent que s'il est joignable :
 * profil actif, et compte qui peut ouvrir une session ({@see MembresJoignables}).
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
