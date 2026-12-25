<?php

namespace Tests\Feature\Api\Admin;

use App\Jobs\Notifications\PrevenirLesTiersDeLaSuspension;
use App\Mail\InvitationMailable;
use App\Models\AccountDeletionRequest;
use App\Models\Activity;
use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\KycDossierStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\Enums\UserStatus;
use App\Models\Invitation;
use App\Models\KycDossier;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Account\AccountDeletionService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Mail;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * P318.06 (TCK-3738 ; ADR-0048, amendement du 2026-12-25, point 6) — la console rouvre une agence fermée au dossier
 * encore vérifié, puis lui nomme un administrateur. Le titre d'administrateur principal ne se transmet pas.
 */
class AgenceRouverteParLaConsoleTest extends TestCase
{
    use CreatesAgencyMembers, OperateursPlateforme, RefreshDatabase;

    private const MOTIF = 'Le bailleur reprend la gestion.';

    private Agency $agence;

    private User $principal;

    private User $bailleur;

    protected function setUp(): void
    {
        parent::setUp();
        Mail::fake();
        $this->agence = Agency::factory()->create(['status' => AgencyStatus::Active, 'is_verified' => true, 'verified_at' => now()->subMonth()]);
        KycDossier::query()->create([
            'subject_type' => Agency::class, 'subject_id' => $this->agence->id, 'status' => KycDossierStatus::Verified,
            'submitted_at' => now()->subMonths(2), 'reviewed_at' => now()->subMonth(), 'expires_at' => now()->addYear(),
        ]);
        $this->principal = $this->agencyAdmin($this->agence);
        $this->agence->forceFill(['primary_admin_id' => $this->principal->id])->save();
        $this->bailleur = User::factory()->withOwnerProfile($this->agence)->create();
    }

    public function test_fermee_par_un_effacement_l_agence_est_rouverte_puis_recoit_un_administrateur(): void
    {
        $this->fermerParUnEffacement();
        Bus::fake([PrevenirLesTiersDeLaSuspension::class]);
        $operateur = $this->actingAsRole('super_admin');

        $this->rouvrir()->assertOk()->assertJsonPath('data.status', 'active')->assertJsonPath('data.is_verified', true);
        Bus::assertNotDispatched(PrevenirLesTiersDeLaSuspension::class);
        $trace = Activity::query()->where('event', 'super_admin_agency_reopened')->sole();
        $this->assertSame([$operateur->id, 'inactive', 'active', self::MOTIF], [
            (int) $trace->causer_id, $trace->properties['old_status'], $trace->properties['new_status'], $trace->properties['reason'],
        ]);
        $this->rouvrir()->assertStatus(422)->assertJsonPath('code', 'agency.not_closed');

        $this->fiche()->assertJsonPath('data.without_administrator', true);
        $this->nommer(['user_id' => $this->bailleur->id])->assertOk()->assertJsonPath('data', ['outcome' => 'named', 'user_id' => $this->bailleur->id]);

        $this->assertTrue($this->bailleur->isAgencyAdminAt($this->agence->id));
        $this->assertSame($this->principal->id, (int) $this->agence->refresh()->primary_admin_id, 'le titre ne se transmet pas');
        $nomination = Activity::query()->where('event', 'super_admin_agency_admin_named')->sole();
        $this->assertSame([$operateur->id, self::MOTIF, $this->bailleur->id], [
            (int) $nomination->causer_id, $nomination->properties['reason'], $nomination->properties['user_id'],
        ]);
        $this->fiche()->assertJsonPath('data.without_administrator', false);
        $this->nommer(['user_id' => $this->bailleur->id])->assertStatus(422)->assertJsonPath('code', 'agency.has_administrator');
    }

    public function test_un_dossier_non_verifie_ne_se_rouvre_pas(): void
    {
        $this->agence->forceFill(['status' => AgencyStatus::Inactive])->save();
        $this->actingAsRole('super_admin');

        $this->agence->kycDossier()->update(['status' => KycDossierStatus::Pending->value]);
        $this->rouvrir()->assertStatus(422)->assertJsonPath('code', 'agency.reopen_kyc_not_verified');
        $this->agence->kycDossier()->update(['status' => KycDossierStatus::Verified->value, 'expires_at' => now()->subDay()]);
        $this->rouvrir()->assertStatus(422)->assertJsonPath('code', 'agency.reopen_kyc_not_verified');
        $this->agence->kycDossier()->delete();
        $this->rouvrir()->assertStatus(422)->assertJsonPath('code', 'agency.reopen_kyc_not_verified');

        $this->assertSame(AgencyStatus::Inactive, $this->agence->refresh()->status);
    }

    public function test_une_agence_suspendue_ne_se_rouvre_pas_par_ce_geste(): void
    {
        $this->agence->forceFill(['status' => AgencyStatus::Suspended])->save();
        $this->actingAsRole('super_admin');

        $this->rouvrir()->assertStatus(422)->assertJsonPath('code', 'agency.not_closed');
    }

    public function test_une_personne_hors_de_l_agence_est_invitee_et_n_entre_qu_en_acceptant(): void
    {
        $this->fermerParUnEffacement();
        $this->actingAsRole('super_admin');
        $personne = ['email' => 'awa@example.com', 'first_name' => 'Awa', 'last_name' => 'Ndiaye'];

        $this->nommer($personne)->assertStatus(422)->assertJsonPath('code', 'agency.not_active');
        $this->rouvrir()->assertOk();
        $this->nommer(['user_id' => User::factory()->create()->id])->assertStatus(422)->assertJsonPath('code', 'agency_member.not_in_agency');
        $this->nommer($personne)->assertOk()->assertJsonPath('data', ['outcome' => 'invited', 'user_id' => null]);

        $invitation = Invitation::query()->sole();
        $this->assertSame(['agency_admin', 'awa@example.com', $this->agence->id], [$invitation->role, $invitation->email, (int) $invitation->agency_id]);
        Mail::assertSent(InvitationMailable::class, 1);
        $this->assertFalse(AgencyAdminProfile::query()->where('agency_id', $this->agence->id)->active()->exists());

        $this->app['auth']->forgetGuards();
        $this->postJson("/api/invitations/{$invitation->token}/accept", ['first_name' => 'Awa', 'last_name' => 'Ndiaye', 'password' => 'Sup3r-secret!'])->assertOk();
        $this->assertTrue(AgencyAdminProfile::query()->where('agency_id', $this->agence->id)->active()->exists());
        $this->assertSame($this->principal->id, (int) $this->agence->refresh()->primary_admin_id);
    }

    public function test_un_seul_administrateur_bloque_laisse_nommer_un_agent(): void
    {
        $agent = $this->agencyAgent($this->agence);
        $this->actingAsRole('super_admin');
        $this->nommer(['user_id' => $agent->id])->assertStatus(422)->assertJsonPath('code', 'agency.has_administrator');

        $this->principal->forceFill(['status' => UserStatus::Blocked])->save();
        $this->nommer(['user_id' => $agent->id])->assertOk();
        $this->assertFalse(AgentProfile::query()->where('user_id', $agent->id)->exists());
        $this->assertTrue($agent->isAgencyAdminAt($this->agence->id));
    }

    public function test_les_deux_gestes_sont_au_seul_super_admin_et_demandent_un_motif(): void
    {
        $this->agence->forceFill(['status' => AgencyStatus::Inactive])->save();
        foreach ([PlatformProfileLevel::Support, PlatformProfileLevel::Viewer] as $niveau) {
            $this->agirEnOperateur($niveau);
            $this->rouvrir()->assertForbidden();
            $this->nommer(['user_id' => $this->bailleur->id])->assertForbidden();
        }
        $this->fiche()->assertJsonMissingPath('data.without_administrator');
        $this->actingAs($this->principal, 'sanctum');
        $this->rouvrir()->assertForbidden();
        $this->nommer(['user_id' => $this->bailleur->id])->assertForbidden();

        $this->actingAsRole('super_admin');
        $this->postJson("/api/admin/agencies/{$this->agence->id}/reopen")->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->postJson("/api/admin/agencies/{$this->agence->id}/administrator")->assertStatus(422)->assertJsonValidationErrors(['reason', 'user_id', 'email']);
        $this->nommer(['user_id' => $this->bailleur->id, 'email' => 'awa@example.com', 'first_name' => 'Awa', 'last_name' => 'Ndiaye'])
            ->assertStatus(422)->assertJsonValidationErrors('email');
    }

    /** P96.02 — un compte supprimé suit le chemin de l'identifiant absent. */
    public function test_un_compte_supprime_est_refuse_sur_le_champ(): void
    {
        $supprime = User::factory()->create();
        $supprime->delete();
        $this->actingAsRole('super_admin');

        $this->nommer(['user_id' => $supprime->id])->assertStatus(422)->assertJsonValidationErrors(['user_id']);
    }

    private function fermerParUnEffacement(): void
    {
        $demande = AccountDeletionRequest::factory()->due()->create(['user_id' => $this->principal->id]);
        app(AccountDeletionService::class)->executeDeletion($demande);
        $this->assertSame(AgencyStatus::Inactive, $this->agence->refresh()->status);
    }

    private function rouvrir()
    {
        return $this->postJson("/api/admin/agencies/{$this->agence->id}/reopen", ['reason' => self::MOTIF]);
    }

    /** @param  array<string, mixed>  $qui */
    private function nommer(array $qui)
    {
        return $this->postJson("/api/admin/agencies/{$this->agence->id}/administrator", $qui + ['reason' => self::MOTIF]);
    }

    private function fiche()
    {
        return $this->getJson("/api/admin/agencies/{$this->agence->id}")->assertOk();
    }
}
