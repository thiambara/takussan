<?php

namespace Tests\Feature\Team;

use App\Models\Agency;
use App\Models\Enums\Capability;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3476 (P290.03 ; ADR-0031, amendement du 2026-12-24, point 3) — suspendre et retirer un agent se font par deux
 * portes, `agencies/{a}/…` et `profiles/{p}` : mêmes acteurs, mêmes verdicts. `/api/profiles` jugeait `team.invite`.
 */
class DeuxPortesDuRetraitTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agency = Agency::factory()->create();
    }

    /** @return array<string, array{0: string, 1: bool, 2: bool}> l'acteur, s'il suspend, s'il retire */
    public static function acteurs(): array
    {
        return [
            'agent ordinaire' => ['agent', false, false],
            'agent avec team.invite' => ['agent+invite', false, false],
            'agent avec team.suspend' => ['agent+suspend', true, false],
            'agent avec team.remove' => ['agent+remove', false, true],
            'administrateur' => ['admin', true, true],
            'administrateur sans team.suspend ni team.remove' => ['admin-depouille', false, false],
            'administrateur principal sans ces capacités' => ['principal-depouille', true, true],
            'administrateur sous l\'espace d\'une autre agence' => ['admin-ailleurs', false, false],
            'administrateur principal sous l\'espace d\'une autre agence' => ['principal-ailleurs', true, true],
            'administrateur d\'une autre agence' => ['etranger', false, false],
        ];
    }

    #[DataProvider('acteurs')]
    public function test_les_deux_portes_rendent_le_meme_verdict(string $qui, bool $suspend, bool $retire): void
    {
        $this->incarner($qui);

        $verdicts = [];
        foreach (['agence', 'profil'] as $porte) {
            $cible = AgentProfile::factory()->create(['agency_id' => $this->agency->id, 'status' => 'active']);
            $this->verifier($this->suspendre($porte, $cible, true), $suspend, "suspendre, porte {$porte}");
            $this->assertSame($suspend ? 'suspended' : 'active', $cible->fresh()->status->value, "{$qui}, {$porte}");

            $suspendu = AgentProfile::factory()->create(['agency_id' => $this->agency->id, 'status' => 'suspended']);
            $this->verifier($this->suspendre($porte, $suspendu, false), $suspend, "réactiver, porte {$porte}");
            $this->assertSame($suspend ? 'active' : 'suspended', $suspendu->fresh()->status->value, "{$qui}, {$porte}");

            $partant = AgentProfile::factory()->create(['agency_id' => $this->agency->id, 'status' => 'active']);
            $this->verifier($this->retirer($porte, $partant), $retire, "retirer, porte {$porte}");
            $this->assertSame($retire, $partant->fresh()->trashed(), "{$qui}, {$porte}");
        }
    }

    private function verifier(TestResponse $reponse, bool $permis, string $geste): void
    {
        $permis
            ? $this->assertTrue($reponse->isSuccessful(), "{$geste} : {$reponse->getStatusCode()}")
            : $this->assertSame(403, $reponse->getStatusCode(), $geste);
    }

    private function suspendre(string $porte, AgentProfile $cible, bool $suspend): TestResponse
    {
        return $porte === 'agence'
            ? $this->postJson("/api/agencies/{$this->agency->id}/team/{$cible->user_id}/".($suspend ? 'suspend' : 'reactivate'))
            : $this->patchJson("/api/profiles/{$cible->id}/suspend", ['active' => ! $suspend]);
    }

    private function retirer(string $porte, AgentProfile $cible): TestResponse
    {
        return $this->deleteJson($porte === 'agence'
            ? "/api/agencies/{$this->agency->id}/members/{$cible->user_id}"
            : "/api/profiles/{$cible->id}");
    }

    private function incarner(string $qui): void
    {
        $depouille = [Capability::TeamSuspend, Capability::TeamRemove];
        $acteur = match ($qui) {
            'agent' => $this->agencyAgent($this->agency),
            'agent+invite' => $this->agentWith($this->agency, Capability::TeamInvite),
            'agent+suspend' => $this->agentWith($this->agency, Capability::TeamSuspend),
            'agent+remove' => $this->agentWith($this->agency, Capability::TeamRemove),
            'admin', 'admin-ailleurs', 'principal-ailleurs' => $this->agencyAdmin($this->agency),
            'admin-depouille', 'principal-depouille' => $this->adminWithout($this->agency, ...$depouille),
            'etranger' => $this->agencyAdmin(Agency::factory()->create()),
        };
        if (str_starts_with($qui, 'principal')) {
            $this->agency->update(['primary_admin_id' => $acteur->id]);
        }
        $this->actingAsApi($acteur);
        if (str_ends_with($qui, 'ailleurs')) {
            $this->withHeaders(['X-Profile-Id' => $this->espaceAilleurs($acteur)]);
        }
    }

    private function espaceAilleurs(User $acteur): string
    {
        $profil = AgencyAdminProfile::factory()->create(['user_id' => $acteur->id, 'agency_id' => Agency::factory()->create()->id]);

        return "agency_admin:{$profil->id}";
    }
}
