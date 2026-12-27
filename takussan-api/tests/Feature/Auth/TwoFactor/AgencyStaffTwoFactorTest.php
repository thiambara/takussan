<?php

namespace Tests\Feature\Auth\TwoFactor;

use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Integration;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Profiles\PlatformProfile;
use App\Models\RoleDelegation;
use App\Models\User;
use App\Support\Security\TwoFactorRequirement;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * TCK-589 AC8 — la 2FA exigée là où l'argent circule (contrainte 7) : un admin
 * d'agence sans second facteur ne touche plus aux reversements, aux intégrations
 * (l'alias `PATCH` SANS NOM compris), ni aux rôles ; avec l'interrupteur d'agence
 * `settings.require_team_two_factor`, l'agent non plus. Jamais le bailleur.
 *
 * Rouge sur `5f872f1f` : aucun middleware d'exigence 2FA n'existait.
 */
class AgencyStaffTwoFactorTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agency;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agency = Agency::factory()->create();
    }

    /** @return array<string, array{0: string}> */
    public static function routes(): array
    {
        return [
            'POST /payouts' => ['payout'],
            'PATCH /integrations/{id} (sans nom)' => ['integration'],
            'PUT /agencies/{a}/roles/{r}/capabilities' => ['capabilities'],
        ];
    }

    #[DataProvider('routes')]
    public function test_un_admin_d_agence_sans_2fa_recoit_403(string $route): void
    {
        $this->actingAsRole('agency_admin', ['agency' => $this->agency, 'two_factor_enabled' => false]);

        $this->appeler($route)->assertForbidden()->assertJsonPath('code', 'two_factor_required');
    }

    #[DataProvider('routes')]
    public function test_un_admin_d_agence_avec_2fa_passe_la_garde(string $route): void
    {
        $this->actingAsRole('agency_admin', ['agency' => $this->agency]);

        $this->assertNotSame('two_factor_required', $this->appeler($route)->json('code'));
    }

    #[DataProvider('routes')]
    public function test_un_bailleur_sans_2fa_n_est_pas_concerne(string $route): void
    {
        $this->actingAsRole('owner', ['agency' => $this->agency]);

        $this->assertNotSame('two_factor_required', $this->appeler($route)->json('code'));
    }

    #[DataProvider('routes')]
    public function test_un_agent_sans_2fa_n_est_concerne_qu_avec_l_interrupteur(string $route): void
    {
        $this->actingAsRole('agent', ['agency' => $this->agency]);
        $this->assertNotSame('two_factor_required', $this->appeler($route)->json('code'));

        $this->agency->forceFill(['settings' => ['require_team_two_factor' => true]])->save();
        $this->appeler($route)->assertForbidden()->assertJsonPath('code', 'two_factor_required');
    }

    /**
     * Après TCK-587 : le personnel se juge par `MembershipCapabilityResolver::isStaffAt` — un
     * profil ACTIF ou une délégation active. Le délégué est concerné, l'agent suspendu ne l'est plus.
     */
    public function test_le_personnel_est_celui_du_predicat_de_587(): void
    {
        $this->agency->forceFill(['settings' => ['require_team_two_factor' => true]])->save();

        // TCK-2202 (ADR-0031, amendement du 2026-10-24, § A) — une délégation n'est en vigueur que si
        // le délégué garde un profil actif dans l'agence : un bailleur, qui n'y est pas personnel seul.
        $delegue = User::factory()->create();
        OwnerProfile::query()->create(['user_id' => $delegue->id, 'agency_id' => $this->agency->id]);
        RoleDelegation::factory()->create([
            'user_id' => $delegue->id, 'agency_id' => $this->agency->id, 'role' => 'agent',
            'delegator_id' => AgencyAdminProfile::factory()->create(['agency_id' => $this->agency->id])->user_id,
        ]);
        $this->assertTrue(TwoFactorRequirement::requiredAtAgency($delegue, $this->agency->id));

        $suspendu = User::factory()->create();
        AgentProfile::factory()->create([
            'user_id' => $suspendu->id,
            'agency_id' => $this->agency->id,
            'status' => AgentProfileStatus::Suspended,
        ]);
        $this->assertFalse(TwoFactorRequirement::requiredAtAgency($suspendu, $this->agency->id));
    }

    /** @return array<string, array{array<string, mixed>, array<string, mixed>}> l'état du profil sans effet, puis en vigueur */
    public static function profilsQuiNImposentPlusRien(): array
    {
        return [
            'admin suspendu' => [['status' => 'suspended'], ['status' => 'active']],
            'admin archivé' => [['status' => 'archived'], ['status' => 'active']],
            'opérateur retiré' => [['revoked_at' => '2026-12-01 00:00:00'], ['revoked_at' => null]],
        ];
    }

    /**
     * P317.03 (TCK-3729 ; ADR-0033, amendement du 2026-12-25, point 2) — seul un profil ACTIF impose le second facteur,
     * et l'obligation revient avec lui : sur une action protégée comme sur la désactivation, qu'annonce `/auth/me`.
     *
     * @param  array<string, mixed>  $sansEffet
     * @param  array<string, mixed>  $enVigueur
     */
    #[DataProvider('profilsQuiNImposentPlusRien')]
    public function test_un_profil_sans_effet_n_impose_plus_le_second_facteur(array $sansEffet, array $enVigueur): void
    {
        $user = $this->actingAsRole('agent', ['agency' => $this->agency, 'password' => 'password123']);
        $ancien = array_key_exists('revoked_at', $sansEffet)
            ? PlatformProfile::factory()->create(['user_id' => $user->id])
            : AgencyAdminProfile::factory()->create(['user_id' => $user->id]);

        $ancien->forceFill($sansEffet)->save();
        Sanctum::actingAs($user->fresh());
        $this->assertNotSame('two_factor_required', $this->appeler('payout')->json('code'));
        // Un geste dont la preuve récente n'est demandée qu'à la plateforme (`STEP_UP_FOR_PLATFORM`).
        $this->assertNotSame('two_factor_required', $this->putJson("/api/users/{$user->id}/role", ['role' => 'agent'])->json('code'));
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('two_factor_mandatory', false);

        $ancien->forceFill($enVigueur)->save();
        Sanctum::actingAs($user->fresh());
        $this->appeler('payout')->assertForbidden()->assertJsonPath('code', 'two_factor_required');
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('two_factor_mandatory', true);

        $user->forceFill(['two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET])->save();
        Sanctum::actingAs($user->fresh());
        $this->postJson('/api/auth/two-factor/disable', ['password' => 'password123'])
            ->assertStatus(422)->assertJsonPath('code', 'two_factor_mandatory');
        $ancien->forceFill($sansEffet)->save();
        Sanctum::actingAs($user->fresh());
        $this->postJson('/api/auth/two-factor/disable', ['password' => 'password123'])->assertOk();
    }

    public function test_l_interrupteur_d_une_autre_agence_ne_concerne_pas_l_agent(): void
    {
        Agency::factory()->create(['settings' => ['require_team_two_factor' => true]]);
        $this->actingAsRole('agent', ['agency' => $this->agency]);

        $this->assertNotSame('two_factor_required', $this->appeler('capabilities')->json('code'));
    }

    public function test_une_lecture_de_famille_reste_ouverte(): void
    {
        $this->actingAsRole('agency_admin', ['agency' => $this->agency, 'two_factor_enabled' => false]);

        $this->getJson('/api/payouts')->assertOk();
    }

    public function test_l_interrupteur_se_pose_par_la_mise_a_jour_de_l_agence_sans_effacer_les_autres_reglages(): void
    {
        $this->agency->forceFill(['settings' => ['watermark_enabled' => true]])->save();
        $admin = $this->actingAsRole('agency_admin', ['agency' => $this->agency]);
        $this->agency->forceFill(['primary_admin_id' => $admin->id])->save();

        $this->patchJson("/api/agencies/{$this->agency->id}", ['settings' => ['require_team_two_factor' => true]])
            ->assertOk()
            ->assertJsonPath('data.settings.require_team_two_factor', true)
            ->assertJsonPath('data.settings.watermark_enabled', true);
    }

    private function appeler(string $route): TestResponse
    {
        return match ($route) {
            'payout' => $this->postJson('/api/payouts', []),
            'integration' => $this->patchJson(
                // Une seule par agence : la fabrique tire le fournisseur au hasard parmi trois, et
                // l'unicité `(provider, agency_id)` rougissait un appel sur trois au second tour.
                '/api/integrations/'.Integration::query()->firstOrCreate(
                    ['agency_id' => $this->agency->id, 'provider' => 'wave'],
                    Integration::factory()->raw(['agency_id' => $this->agency->id, 'provider' => 'wave']),
                )->id,
                ['is_active' => false],
            ),
            'capabilities' => $this->putJson(
                "/api/agencies/{$this->agency->id}/roles/".AgencyRole::factory()->create(['agency_id' => $this->agency->id])->id.'/capabilities',
                ['capabilities' => []],
            ),
        };
    }
}
