<?php

namespace Tests\Feature\Governance;

use App\Domain\Notifications\NotificationCode;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Enums\AgencyRoleBaseType;
use App\Models\Enums\Capability;
use App\Models\Enums\UserStatus;
use App\Models\Integration;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Membership\AgencyRoleService;
use App\Services\Membership\AgencySystemRoleSeeder;
use App\Services\Notifications\NotificationRenderer;
use App\Services\Payout\PayoutApprovalThreshold;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\ApiTestCase;

/**
 * TCK-601 (AC15, ADR-0044 §3) — un acte de gouvernance journalisé avertit les admins ACTIFS de
 * l'agence, sauf son auteur, dans la langue de chacun ; jamais ceux d'une autre agence.
 */
class GovernanceAlertTest extends ApiTestCase
{
    use RefreshDatabase;

    private Agency $agency;

    private User $auteur;

    private User $collegue;

    private User $suspendu;

    private User $ailleurs;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();

        $this->agency = Agency::factory()->create();
        $this->collegue = User::factory()->create(['preferred_language' => 'en']);
        AgencyAdminProfile::factory()->create(['user_id' => $this->collegue->id, 'agency_id' => $this->agency->id]);
        $this->suspendu = User::factory()->create();
        AgencyAdminProfile::factory()->suspended()->create(['user_id' => $this->suspendu->id, 'agency_id' => $this->agency->id]);
        $this->ailleurs = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $this->ailleurs->id, 'agency_id' => Agency::factory()->create()->id]);
        $this->auteur = $this->apiActingAsRole('agency_admin', ['agency' => $this->agency, 'first_name' => 'Awa', 'last_name' => 'Auteure']);
        // L'arrivée de l'auteur est elle-même un acte : on part d'une boîte vide.
        AppNotification::query()->delete();
    }

    /** @return array<int, int> nombre de notifications du code, par destinataire */
    private function recus(NotificationCode $code): array
    {
        return collect([$this->auteur, $this->collegue, $this->suspendu, $this->ailleurs])
            ->mapWithKeys(fn (User $u) => [$u->id => AppNotification::query()->where('user_id', $u->id)->where('code', $code->value)->count()])
            ->all();
    }

    private function seulLeCollegue(NotificationCode $code): void
    {
        $this->assertSame([
            $this->auteur->id => 0,
            $this->collegue->id => 1,
            $this->suspendu->id => 0,
            $this->ailleurs->id => 0,
        ], $this->recus($code));
    }

    public function test_les_capacites_d_un_role_remplacees_avertissent_les_autres_admins(): void
    {
        $role = app(AgencyRoleService::class)->create($this->agency, ['name' => 'Comptable', 'base_profile_type' => AgencyRoleBaseType::Agent->value]);
        $this->actingAsWithStepUp($this->auteur);

        $this->apiPut("/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities", [
            'capabilities' => [Capability::CrmExport->value],
        ])->assertOk();

        $this->seulLeCollegue(NotificationCode::GovernanceRoleCapabilitiesChanged);
        // Dans la langue du destinataire, avec le rôle et l'auteur.
        $notification = AppNotification::query()->where('user_id', $this->collegue->id)->sole();
        $this->assertSame('Role permissions changed', $notification->title);
        $this->assertStringContainsString('Comptable', $notification->body);
        $this->assertStringContainsString('Awa', $notification->body);
    }

    /**
     * P164.04 (TCK-1808) — un rôle système est rangé par son code (`base_profile_type`) et rendu
     * dans la langue du destinataire, jamais par son nom français rangé ; un rôle créé garde son nom.
     */
    public function test_un_role_systeme_est_nomme_dans_la_langue_du_destinataire(): void
    {
        $role = app(AgencySystemRoleSeeder::class)->systemRoleFor((int) $this->agency->id, AgencyRoleBaseType::AgencyAdmin);
        AppNotification::query()->delete();

        // TCK-3437 — tous les admins portent ce rôle : la gestion des rôles y reste.
        app(AgencyRoleService::class)->replaceCapabilities($role, [Capability::CrmExport, Capability::TeamAssignRole]);

        $notification = AppNotification::query()->where('user_id', $this->collegue->id)
            ->where('code', NotificationCode::GovernanceRoleCapabilitiesChanged->value)->sole();
        $this->assertSame('agency_admin', $notification->params['role']);
        $this->assertStringNotContainsString('Administrateur', $notification->body);
        $this->assertStringContainsString('agency administrator', $notification->body);
        $this->assertStringContainsString(
            "administrateur d'agence",
            app(NotificationRenderer::class)->render(NotificationCode::GovernanceRoleCapabilitiesChanged, $notification->params, 'fr'),
        );
    }

    public function test_un_role_cree_garde_son_nom_dans_l_avis(): void
    {
        $role = app(AgencyRoleService::class)->create($this->agency, ['name' => 'Comptable', 'base_profile_type' => AgencyRoleBaseType::AgencyAdmin->value]);
        AppNotification::query()->delete();

        app(AgencyRoleService::class)->replaceCapabilities($role, [Capability::CrmExport]);

        $notification = AppNotification::query()->where('user_id', $this->collegue->id)
            ->where('code', NotificationCode::GovernanceRoleCapabilitiesChanged->value)->sole();
        $this->assertSame('Comptable', $notification->params['role']);
        $this->assertStringContainsString('the role Comptable', $notification->body);
    }

    /** TCK-1318 (P126.05) — un admin actif au compte bloqué n'est pas averti. */
    public function test_un_admin_au_compte_bloque_n_est_pas_averti(): void
    {
        $bloque = User::factory()->create(['status' => UserStatus::Blocked]);
        AgencyAdminProfile::factory()->create(['user_id' => $bloque->id, 'agency_id' => $this->agency->id]);
        $role = app(AgencyRoleService::class)->create($this->agency, ['name' => 'Comptable', 'base_profile_type' => AgencyRoleBaseType::Agent->value]);
        $this->actingAsWithStepUp($this->auteur);

        $this->apiPut("/api/agencies/{$this->agency->id}/roles/{$role->id}/capabilities", [
            'capabilities' => [Capability::CrmExport->value],
        ])->assertOk();

        $this->seulLeCollegue(NotificationCode::GovernanceRoleCapabilitiesChanged);
        $this->assertSame(0, AppNotification::query()->where('user_id', $bloque->id)->count());
    }

    public function test_un_export_crm_avertit_un_export_de_paiements_non(): void
    {
        activity('export')->causedBy($this->auteur)->event('data_exported')
            ->withProperties(['entity' => 'customers', 'agency_id' => $this->agency->id])->log('data_exported');
        $this->seulLeCollegue(NotificationCode::GovernanceDataExported);

        activity('export')->causedBy($this->auteur)->event('data_exported')
            ->withProperties(['entity' => 'payments', 'agency_id' => $this->agency->id])->log('data_exported');
        $this->seulLeCollegue(NotificationCode::GovernanceDataExported);
    }

    public function test_un_nouvel_admin_avertit_les_admins_en_place(): void
    {
        $nouveau = User::factory()->create(['first_name' => 'Moussa', 'last_name' => 'Nouveau']);
        AgencyAdminProfile::factory()->create(['user_id' => $nouveau->id, 'agency_id' => $this->agency->id]);

        $this->seulLeCollegue(NotificationCode::GovernanceAdminAdded);
        $this->assertStringContainsString('Moussa', AppNotification::query()->where('user_id', $this->collegue->id)->sole()->body);
    }

    /** P193.05 (TCK-2053) — un admin créé par téléphone, sans nom : `nameWithoutContact()`, pas un trou. */
    public function test_un_nouvel_admin_sans_nom_est_nomme_sans_trou(): void
    {
        $nouveau = User::factory()->create([
            'first_name' => '', 'last_name' => '', 'email' => null, 'username' => 'moussa221', 'phone' => '+221770000196',
        ]);
        AgencyAdminProfile::factory()->create(['user_id' => $nouveau->id, 'agency_id' => $this->agency->id]);

        $this->assertSame('moussa221', AppNotification::query()->where('user_id', $this->collegue->id)->sole()->params['member']);
    }

    public function test_une_integration_creee_modifiee_supprimee_avertit_a_chaque_fois(): void
    {
        $integration = Integration::factory()->create(['agency_id' => $this->agency->id, 'provider' => 'wave']);
        $integration->update(['is_active' => false]);
        $integration->update(['last_used_at' => now()]); // ni acte, ni alerte
        $integration->delete();

        $this->assertSame(3, $this->recus(NotificationCode::GovernanceIntegrationChanged)[$this->collegue->id]);
        $this->assertSame(0, $this->recus(NotificationCode::GovernanceIntegrationChanged)[$this->auteur->id]);
        $this->assertSame(0, $this->recus(NotificationCode::GovernanceIntegrationChanged)[$this->ailleurs->id]);
        foreach (AppNotification::query()->where('user_id', $this->collegue->id)->get() as $notification) {
            // P164.01 (TCK-1468) — le code est rangé, le libellé est rendu.
            $this->assertSame('wave', $notification->params['provider']);
            $this->assertStringContainsString('Wave', $notification->body);
        }
    }

    /** Raccord TCK-293 — régénérer l'URL secrète de webhook est un geste sur l'intégration. */
    public function test_une_url_de_webhook_regeneree_avertit(): void
    {
        $integration = Integration::factory()->create(['agency_id' => $this->agency->id, 'provider' => 'wave']);
        AppNotification::query()->delete();

        $this->actingAsWithStepUp($this->auteur);
        $this->postJson("/api/integrations/{$integration->id}/webhook-endpoint")->assertOk();

        $this->seulLeCollegue(NotificationCode::GovernanceIntegrationChanged);
        $this->assertStringContainsString('Wave', AppNotification::query()->where('user_id', $this->collegue->id)->sole()->body);
    }

    /** Une écriture sans auteur (seeder, commande) n'est pas un acte de membre : aucune alerte. */
    public function test_une_ecriture_sans_auteur_n_avertit_personne(): void
    {
        $this->app['auth']->forgetGuards();
        AgencyAdminProfile::factory()->create(['user_id' => User::factory()->create()->id, 'agency_id' => $this->agency->id]);

        $this->assertSame(0, AppNotification::query()->count());
    }

    /** Raccord TCK-594 : l'événement écrit par son service, `PayoutApprovalThreshold`. */
    public function test_un_seuil_d_approbation_modifie_avertit(): void
    {
        $this->assertSame(
            PayoutApprovalThreshold::APPLIED,
            app(PayoutApprovalThreshold::class)->change($this->agency, $this->auteur, 500000),
        );

        $this->seulLeCollegue(NotificationCode::GovernanceApprovalThresholdChanged);
    }

    /**
     * TCK-1763 (P161.05) — une alerte de gouvernance ouvre `/app/agency/audit`, page réservée aux
     * agences `standard` : un espace `individual` n'en reçoit aucune, comme `ReviewNotifier::toModerate`.
     */
    public function test_une_agence_individuelle_n_avertit_personne(): void
    {
        $espace = Agency::factory()->individual()->create();
        $second = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $second->id, 'agency_id' => $espace->id]);
        AppNotification::query()->delete();

        activity('export')->causedBy($this->auteur)->event('data_exported')
            ->withProperties(['entity' => 'customers', 'agency_id' => $espace->id])->log('data_exported');

        $this->assertSame(0, AppNotification::query()->where('user_id', $second->id)->count());
    }

    /** TCK-3507 (P291.05) — affecter un rôle à un membre alerte, comme changer les droits d'un rôle ; le réaffecter à l'identique, non. */
    public function test_un_role_affecte_a_un_membre_avertit_les_autres_admins(): void
    {
        $role = app(AgencyRoleService::class)->create($this->agency, ['name' => 'Comptable', 'base_profile_type' => AgencyRoleBaseType::Agent->value]);
        $membre = AgentProfile::factory()->create([
            'agency_id' => $this->agency->id,
            'user_id' => User::factory()->create(['first_name' => 'Moussa', 'last_name' => 'Fall'])->id,
        ]);
        AppNotification::query()->delete();
        $this->actingAsWithStepUp($this->auteur);

        foreach ([1, 2] as $_) {
            $this->patchJson("/api/profiles/{$membre->id}/agency-role", ['profile_type' => 'agent', 'agency_role_id' => $role->id])->assertOk();
        }

        $this->seulLeCollegue(NotificationCode::GovernanceRoleAssigned);
        $notification = AppNotification::query()->where('user_id', $this->collegue->id)->sole();
        $this->assertSame('Role assigned', $notification->title);
        foreach (['Comptable', 'Moussa', 'Awa'] as $nom) {
            $this->assertStringContainsString($nom, $notification->body);
        }
        // Un profil sans compte : la phrase sans le nom, jamais un trou.
        $this->assertSame(
            'Le rôle agent a été attribué à un membre par Awa Auteure.',
            app(NotificationRenderer::class)->render(NotificationCode::GovernanceRoleAssigned, ['role' => 'agent', 'member' => '', 'actor' => 'Awa Auteure'], 'fr'),
        );
    }
}
