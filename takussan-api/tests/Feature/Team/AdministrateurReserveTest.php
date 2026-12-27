<?php

namespace Tests\Feature\Team;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Membership\AdministrateurReserve;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3705 (P311.02 ; ADR-0031 § 2) — suspendre, retirer ou rétrograder un ADMINISTRATEUR est réservé à un administrateur
 * actif de l'agence, à son administrateur principal ou à la console : une règle, {@see AdministrateurReserve}. La
 * capacité du geste (`team.suspend`, `team.remove`, `team.assign_role`) suffit toujours sur un agent.
 */
class AdministrateurReserveTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const CAPACITES = [Capability::TeamSuspend, Capability::TeamRemove, Capability::TeamAssignRole];

    private Agency $agency;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agency = Agency::factory()->create();
        // Un administrateur de plus : aucun refus ne doit venir du « dernier administrateur ».
        $this->agencyAdmin($this->agency);
    }

    /** @return array<string, array{string, string}> le geste, le code de son refus */
    public static function gestes(): array
    {
        return [
            'suspendre' => ['suspendre', 'team.admin_suspension_reserved'],
            'réactiver' => ['reactiver', 'team.admin_suspension_reserved'],
            'retirer' => ['retirer', 'team.admin_departure_reserved'],
            'retirer par son profil d\'agent' => ['retirer-profil', 'team.admin_departure_reserved'],
            'rendre agent' => ['agent', 'team.admin_departure_reserved'],
            'rendre bailleur' => ['owner', 'team.admin_departure_reserved'],
        ];
    }

    /** @return array<string, array{string}> */
    public static function gestesSansCode(): array
    {
        return array_map(static fn (array $cas): array => [$cas[0]], self::gestes());
    }

    private function jouer(string $geste, User $cible, User $auteur): TestResponse
    {
        $this->actingAsApi($auteur);
        $agence = "/api/agencies/{$this->agency->id}";

        return match ($geste) {
            'suspendre' => $this->postJson("{$agence}/team/{$cible->id}/suspend"),
            'reactiver' => $this->postJson("{$agence}/team/{$cible->id}/reactivate"),
            'retirer' => $this->deleteJson("{$agence}/members/{$cible->id}"),
            'retirer-profil' => $this->deleteJson('/api/profiles/'.AgentProfile::query()->where('user_id', $cible->id)->sole()->id),
            default => $this->putJson("/api/users/{$cible->id}/role", ['role' => $geste]),
        };
    }

    private function administrateur(string $geste): User
    {
        $admin = $this->agencyAdmin($this->agency);
        if ($geste === 'reactiver') {
            AgencyAdminProfile::query()->where('user_id', $admin->id)->update(['status' => 'suspended']);
        }
        if ($geste === 'retirer-profil') {
            AgentProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $this->agency->id, 'status' => 'active']);
        }

        return $admin;
    }

    #[DataProvider('gestes')]
    public function test_la_capacite_seule_n_ecarte_pas_un_administrateur(string $geste, string $code): void
    {
        $cible = $this->administrateur($geste);
        $avant = AgencyAdminProfile::query()->where('user_id', $cible->id)->sole()->status;

        $this->jouer($geste, $cible, $this->agentWith($this->agency, ...self::CAPACITES))
            ->assertForbidden()->assertJsonPath('code', $code);

        $this->assertSame($avant, AgencyAdminProfile::query()->where('user_id', $cible->id)->sole()->status);
    }

    #[DataProvider('gestesSansCode')]
    public function test_la_capacite_suffit_sur_un_agent(string $geste): void
    {
        $agent = $this->agencyAgent($this->agency);
        if ($geste === 'reactiver') {
            AgentProfile::query()->where('user_id', $agent->id)->update(['status' => 'suspended']);
        }

        $this->assertTrue($this->jouer($geste, $agent, $this->agentWith($this->agency, ...self::CAPACITES))->isSuccessful());
    }

    #[DataProvider('gestesSansCode')]
    public function test_un_administrateur_actif_ecarte_un_autre_administrateur(string $geste): void
    {
        $this->assertTrue($this->jouer($geste, $this->administrateur($geste), $this->agencyAdmin($this->agency))->isSuccessful());
    }

    /** L'administrateur principal n'a ici qu'un profil d'agent, sans aucune des capacités. */
    #[DataProvider('gestesSansCode')]
    public function test_l_administrateur_principal_ecarte_un_administrateur(string $geste): void
    {
        $principal = $this->agencyAgent($this->agency);
        $this->agency->update(['primary_admin_id' => $principal->id]);

        $this->assertTrue($this->jouer($geste, $this->administrateur($geste), $principal)->isSuccessful());
    }

    /** Un bailleur qui tient `team.remove` ou `team.assign_role` n'écarte pas non plus un administrateur. */
    public function test_un_bailleur_n_ecarte_pas_un_administrateur(): void
    {
        foreach (['retirer', 'agent', 'owner'] as $geste) {
            $this->jouer($geste, $this->administrateur($geste), $this->ownerWith($this->agency, ...self::CAPACITES))
                ->assertForbidden()->assertJsonPath('code', 'team.admin_departure_reserved');
        }
    }
}
