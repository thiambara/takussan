<?php

namespace Tests\Feature\Team;

use App\Models\Activity;
use App\Models\Agency;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Enums\CollaboratorRole;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\RoleDelegationStatus;
use App\Models\Lease;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Services\Agency\AgencyMemberRemovalService;
use App\Services\Maintenance\OwnerApprovalThreshold;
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

        // Vers `owner`, le refus est celui du retrait (TCK-3694).
        $this->changer($porte, $principal, 'agent')
            ->assertStatus(422)->assertJsonPath('code', 'user.role_primary_admin');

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

    /**
     * TCK-3692 (P310.01 ; ADR-0031, amendement du 2026-12-25, point 3) — un bailleur peut être aussi du personnel : son
     * profil de bailleur ne finit que par son départ (`DELETE /api/owners/{p}`), jamais par un changement de rôle. Avant,
     * il partait en corbeille avec le plafond de travaux, sous des biens et des baux qui le désignaient toujours.
     */
    #[DataProvider('portes')]
    public function test_un_bailleur_qui_rejoint_l_equipe_garde_son_profil_de_bailleur(string $porte): void
    {
        [$bailleur, $profil, $bien] = $this->bailleurDUnBienLoue();
        $intervention = MaintenanceRequest::factory()->create(['property_id' => $bien->id]);

        foreach (['agent' => 'isAgentAt', 'agency_admin' => 'isAgencyAdminAt'] as $role => $tient) {
            $this->changer($porte, $bailleur, $role)->assertOk();

            $this->assertTrue($bailleur->fresh()->{$tient}((int) $this->agency->id), $role);
            $this->assertTrue($bailleur->fresh()->isOwnerAt((int) $this->agency->id), $role);
            $this->assertNotSoftDeleted($profil);
            $this->assertSame(0, bccomp('50000', (string) app(OwnerApprovalThreshold::class)->of($intervention->fresh()), 2), $role);
            $this->actingAsApi($this->admin)->getJson("/api/owners/{$profil->id}")->assertOk();
        }
        $this->assertFalse($bailleur->fresh()->isAgentAt((int) $this->agency->id), "le profil d'agent, lui, laisse la place");
    }

    /**
     * TCK-3694 (P310.02) — passer « bailleur », c'est sortir de l'équipe : les refus sont ceux du retrait
     * ({@see AgencyMemberRemovalService}), code compris, et rien n'est écrit.
     */
    #[DataProvider('portes')]
    public function test_passer_bailleur_recoit_les_refus_du_retrait(string $porte): void
    {
        // Un agent qui a encore un bien et une tâche à transmettre.
        $agent = $this->agencyAgent($this->agency);
        $bien = Property::factory()->create(['agency_id' => $this->agency->id]);
        $marque = PropertyCollaborator::query()->forceCreate([
            'property_id' => $bien->id, 'user_id' => $agent->id, 'role' => CollaboratorRole::Agent, 'is_primary' => true,
        ]);
        // L'administrateur principal, puis (vu de lui) le dernier administrateur.
        $principal = $this->agencyAgent($this->agency);
        $this->agency->update(['primary_admin_id' => $principal->id]);

        foreach ([
            [$agent, $this->admin, 'agency_member.portfolio_not_empty'],
            [$principal, $this->admin, 'agency_member.cannot_remove_primary_admin'],
            [$this->admin, $principal, 'agency_member.cannot_remove_last_admin'],
        ] as [$cible, $auteur, $code]) {
            $this->changer($porte, $cible, 'owner', $auteur)->assertStatus(422)->assertJsonPath('code', $code);
            $this->actingAsApi($auteur)->deleteJson("/api/agencies/{$this->agency->id}/members/{$cible->id}")
                ->assertStatus(422)->assertJsonPath('code', $code);

            $this->assertFalse($cible->fresh()->isOwnerAt((int) $this->agency->id), $code);
        }
        $this->assertTrue($agent->fresh()->isAgentAt((int) $this->agency->id));
        $this->assertTrue($marque->fresh()->is_primary);
        $this->assertTrue($this->admin->fresh()->isAgencyAdminAt((int) $this->agency->id));
    }

    #[DataProvider('portes')]
    public function test_un_agent_sans_portefeuille_passe_bailleur_et_sort_de_l_equipe(string $porte): void
    {
        $agent = $this->agencyAgent($this->agency);
        $delegation = RoleDelegation::factory()->forRole('agency_admin')->create(['user_id' => $agent->id, 'agency_id' => $this->agency->id]);

        $this->changer($porte, $agent, 'owner')->assertOk()->assertJsonPath('data.role', 'owner');

        $this->assertTrue($agent->fresh()->isOwnerAt((int) $this->agency->id));
        $this->assertFalse($agent->fresh()->isAgentAt((int) $this->agency->id));
        $this->assertSame(RoleDelegationStatus::Revoked, $delegation->fresh()->status, 'la délégation le gardait dans le personnel');
        $this->assertSame(1, Activity::query()->where('log_name', 'Membership')->where('event', 'agent_removed')
            ->where('subject_id', $agent->id)->where('causer_id', $this->admin->id)->count());
    }

    /** Un bailleur sans profil du personnel n'a rien à quitter : le geste ne change rien, il n'est pas refusé. */
    #[DataProvider('portes')]
    public function test_un_bailleur_reste_bailleur(string $porte): void
    {
        [$bailleur, $profil] = $this->bailleurDUnBienLoue();

        $this->changer($porte, $bailleur, 'owner')->assertOk();

        $this->assertNotSoftDeleted($profil);
        $this->assertTrue($bailleur->fresh()->isOwnerAt((int) $this->agency->id));
    }

    /**
     * TCK-3980 (P342.07 ; ADR-0108, amendement du 2026-12-26) — le départ d'un bailleur n'est pas une suspension : son profil
     * `inactive` n'empêche plus l'agent ou l'administrateur ACTIF de changer de rôle, et ne se réactive pas.
     */
    #[DataProvider('portes')]
    public function test_un_membre_actif_qui_a_cesse_d_etre_bailleur_change_de_role(string $porte): void
    {
        $agent = $this->agencyAgent($this->agency);
        $profil = OwnerProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $this->agency->id]);
        $this->actingAsApi($this->admin)->deleteJson("/api/owners/{$profil->id}")->assertOk();

        foreach (['agency_admin' => 'isAgencyAdminAt', 'agent' => 'isAgentAt'] as $role => $tient) {
            $this->changer($porte, $agent, $role)->assertOk()->assertJsonPath('data.role', $role);
            $this->assertTrue($agent->fresh()->{$tient}((int) $this->agency->id), $role);
            $this->assertSame(OwnerProfileStatus::Inactive, $profil->fresh()->status);
        }

        $this->changer($porte, $agent, 'owner')->assertStatus(422)->assertJsonPath('code', 'user.role_member_not_active');
        $this->assertTrue($agent->fresh()->isAgentAt((int) $this->agency->id));
    }

    /** @return iterable<string, array{string, ?string, string}> porte, statut du profil d'agent, statut du profil de bailleur */
    public static function membresNonActifs(): iterable
    {
        foreach (self::portes() as $nom => [$porte]) {
            yield "bailleur parti seul, {$nom}" => [$porte, null, 'inactive'];
            yield "agent actif et bailleur bloqué, {$nom}" => [$porte, 'active', 'blocked'];
            yield "agent actif et bailleur en brouillon, {$nom}" => [$porte, 'active', 'draft'];
            yield "agent suspendu et bailleur parti, {$nom}" => [$porte, 'suspended', 'inactive'];
        }
    }

    /** TCK-3980 — ce que TCK-664 protège reste refusé : nul ne reçoit un profil actif neuf sans en tenir un. */
    #[DataProvider('membresNonActifs')]
    public function test_un_membre_non_actif_au_profil_de_bailleur_reste_refuse(string $porte, ?string $agent, string $bailleur): void
    {
        $membre = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $membre->id, 'agency_id' => $this->agency->id, 'status' => $bailleur]);
        if ($agent !== null) {
            AgentProfile::factory()->create(['user_id' => $membre->id, 'agency_id' => $this->agency->id, 'status' => $agent]);
        }

        foreach (['agent', 'agency_admin'] as $role) {
            $this->changer($porte, $membre, $role)->assertStatus(422)->assertJsonPath('code', 'user.role_member_not_active');
        }
        $this->assertDatabaseMissing('agency_admin_profiles', ['user_id' => $membre->id]);
        $this->assertSame($agent === null ? [] : [$agent], AgentProfile::query()->where('user_id', $membre->id)->get()->map(fn (AgentProfile $p) => $p->status->value)->all());
    }

    /** @return array{User, OwnerProfile, Property} un bailleur au plafond de travaux de 50 000, son bien, son bail en cours */
    private function bailleurDUnBienLoue(): array
    {
        $bailleur = User::factory()->create();
        $profil = OwnerProfile::factory()->create([
            'user_id' => $bailleur->id,
            'agency_id' => $this->agency->id,
            'works_approval_threshold' => 50000,
        ]);
        $bien = Property::factory()->create(['agency_id' => $this->agency->id, 'user_id' => $bailleur->id]);
        Lease::factory()->create([
            'agency_id' => $this->agency->id,
            'property_id' => $bien->id,
            'landlord_id' => $bailleur->id,
            'status' => LeaseStatus::Active,
        ]);

        return [$bailleur, $profil, $bien];
    }
}
