<?php

namespace Tests\Feature\Audit;

use App\Models\Activity;
use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\KycDossierStatus;
use App\Models\KycDossier;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Audit\ActivityLogExporter;
use App\Services\Audit\AuditFamilies;
use App\Services\Audit\LectureDeLAgence;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;

/**
 * TCK-4018 (P348.05 ; ADR-0044, amendement « ce que l'agence lit au journal », point 2) — d'un geste de la plateforme,
 * l'agence lit la ligne et le nom de l'opérateur, jamais son adresse ni le texte libre du motif : dans la liste, dans
 * l'historique d'un objet et dans l'export. Seul un motif annoncé transmis lui est servi. La console lit tout.
 */
class GesteDeLaPlateformeLuParLAgenceTest extends ApiTestCase
{
    use RefreshDatabase;

    private const ADRESSE = 'operateur.interne@example.test';

    private Agency $agence;

    private User $operateur;

    private User $membre;

    private User $admin;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agence = Agency::factory()->create(['status' => AgencyStatus::Active, 'is_verified' => true, 'verified_at' => now()]);
        $this->bien = Property::factory()->published()->create(['agency_id' => $this->agence->id]);
        $this->operateur = User::factory()->withTwoFactor()->create(['first_name' => 'Ndeye', 'last_name' => 'Operatrice', 'email' => self::ADRESSE]);
        $this->materializeRoleProfile($this->operateur, 'super_admin');
        $this->membre = User::factory()->create(['first_name' => 'Awa', 'last_name' => 'Membre', 'email' => 'awa.membre@example.test']);
        $this->materializeRoleProfile($this->membre, 'agent', $this->agence);
        $this->admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $this->admin->id, 'agency_id' => $this->agence->id]);
    }

    /** Les trois lectures de l'agence, en une chaîne : ce qui n'y est pas n'est lu nulle part. */
    private function lecturesDeLAgence(string $entite, int $id): string
    {
        $this->actingAsApi($this->admin);

        return $this->apiGet('/api/audit-log?per_page=100')->assertOk()->getContent()
            .$this->apiGet("/api/audit-log/{$entite}/{$id}")->assertOk()->getContent()
            .$this->apiGet('/api/activity-logs/export?format=csv')->assertOk()->streamedContent();
    }

    /** @return array<string, mixed> */
    private function ligne(string $evenement): array
    {
        $this->actingAsApi($this->admin);
        $ligne = collect($this->apiGet('/api/audit-log?per_page=100')->assertOk()->json('data'))->firstWhere('event', $evenement);
        $this->assertNotNull($ligne, "L'agence ne lit pas la ligne « {$evenement} ».");

        return $ligne;
    }

    public function test_credits_ajustes_archivage_en_lot_et_nomination_se_lisent_sans_motif_ni_adresse(): void
    {
        $this->actingAsWithStepUp($this->operateur);
        $this->apiPost("/api/admin/credit-wallets/{$this->agence->id}/adjustments", ['amount' => 5, 'reason' => 'INTERNE-credits'])->assertOk();
        $this->apiPost('/api/admin/properties/bulk-archive', ['ids' => [$this->bien->id], 'reason' => 'INTERNE-archivage'])->assertOk();
        AgencyAdminProfile::query()->where('agency_id', $this->agence->id)->delete();
        $this->apiPost("/api/admin/agencies/{$this->agence->id}/administrator", ['user_id' => $this->membre->id, 'reason' => 'INTERNE-nomination'])->assertOk();
        $this->admin = $this->membre->refresh();

        foreach (['super_admin_credits_adjusted', 'property.archived_bulk', 'super_admin_agency_admin_named'] as $evenement) {
            $ligne = $this->ligne($evenement);
            $this->assertSame('Ndeye Operatrice', $ligne['causer']['name'], $evenement);
            $this->assertNull($ligne['causer']['email'], $evenement);
            $this->assertTrue($ligne['by_platform'], $evenement);
            $this->assertArrayNotHasKey('reason', $ligne['properties'], $evenement);
        }
        $this->assertSame(5, $this->ligne('super_admin_credits_adjusted')['properties']['amount'], 'le reste de la ligne est servi');

        foreach ([['agency', $this->agence->id], ['property', $this->bien->id]] as [$entite, $id]) {
            $lu = $this->lecturesDeLAgence($entite, $id);
            $this->assertStringContainsString('super_admin_credits_adjusted', $lu);
            $this->assertStringContainsString('Ndeye Operatrice', $lu);
            $this->assertStringNotContainsString('INTERNE-', $lu);
            $this->assertStringNotContainsString(self::ADRESSE, $lu);
        }
    }

    public function test_la_reouverture_garde_son_motif_et_la_suspension_le_transmet(): void
    {
        KycDossier::query()->create([
            'subject_type' => Agency::class, 'subject_id' => $this->agence->id, 'status' => KycDossierStatus::Verified,
            'submitted_at' => now(), 'reviewed_at' => now(), 'expires_at' => now()->addYear(),
        ]);
        $this->agence->forceFill(['status' => AgencyStatus::Inactive])->save();
        $this->actingAsWithStepUp($this->operateur);
        $this->apiPost("/api/admin/agencies/{$this->agence->id}/reopen", ['reason' => 'INTERNE-reouverture'])->assertOk();
        activity('Agency')->performedOn($this->agence)->causedBy($this->operateur)->withProperties(['reason' => 'TRANSMIS-suspension'])
            ->event('super_admin_agency_suspended')->log('super_admin_agency_suspended');

        $lu = $this->lecturesDeLAgence('agency', $this->agence->id);
        $this->assertStringContainsString('super_admin_agency_reopened', $lu);
        $this->assertStringNotContainsString('INTERNE-', $lu);
        // Quatre fois en trois lectures : la liste le sert aussi à part, pour la ligne ouverte (TCK-4022).
        $this->assertSame(4, substr_count($lu, 'TRANSMIS-suspension'), 'un motif annoncé transmis se lit dans les trois lectures');
        $this->assertStringNotContainsString(self::ADRESSE, $lu);
    }

    /** Un geste neuf est retenu par défaut : ni l'événement ni la clé ne sont connus, l'auteur suffit. */
    public function test_un_geste_neuf_d_un_operateur_meme_parti_est_retenu(): void
    {
        activity('Property')->performedOn($this->bien)->causedBy($this->operateur)
            ->withProperties(['internal_note' => 'INTERNE-note', 'reason_code' => 'fraud', 'detail' => ['motif' => 'INTERNE-imbrique']])
            ->event('geste_de_demain')->log('geste de demain');
        $this->operateur->platformProfile->forceFill(['revoked_at' => now()])->save();
        $this->operateur->platformProfile->delete();

        $ligne = $this->ligne('geste_de_demain');
        $this->assertEquals(['reason_code' => 'fraud', 'detail' => []], $ligne['properties']);
        $this->assertStringNotContainsString('INTERNE-', $this->lecturesDeLAgence('property', $this->bien->id));
    }

    public function test_un_operateur_sans_nom_se_dit_takussan(): void
    {
        $this->operateur->forceFill(['first_name' => '', 'last_name' => ''])->saveQuietly();
        activity('Property')->performedOn($this->bien)->causedBy($this->operateur)->event('property.withdrawn')->log('x');

        $ligne = $this->ligne('property.withdrawn');
        $this->assertNull($ligne['causer']['name'], 'l’API émet une donnée, l’écran écrit « Takussan »');
        $this->assertTrue($ligne['by_platform']);
        $csv = collect(app(ActivityLogExporter::class)->buildPayload($this->admin, [], $this->agence->id)['rows'])->firstWhere('event', 'property.withdrawn');
        $this->assertSame('Takussan', $csv['causer_name']);
    }

    public function test_le_motif_et_l_adresse_d_un_membre_restent_servis(): void
    {
        activity('Property')->performedOn($this->bien)->causedBy($this->membre)->withProperties(['reason' => 'motif du membre'])
            ->event('property.archived_bulk')->log('x');
        activity('Property')->performedOn($this->bien)->withProperties(['reason' => 'motif du système'])->event('ligne_systeme')->log('x');

        $ligne = $this->ligne('property.archived_bulk');
        $this->assertSame(['motif du membre', 'awa.membre@example.test', false], [$ligne['properties']['reason'], $ligne['causer']['email'], $ligne['by_platform']]);
        $this->assertSame('motif du système', $this->ligne('ligne_systeme')['properties']['reason']);
        $this->assertStringContainsString('motif du membre', $this->lecturesDeLAgence('property', $this->bien->id));
    }

    /** L'opérateur aussi membre de l'agence : ses collègues connaissent son adresse, son motif reste retenu. */
    public function test_un_operateur_membre_de_l_agence_garde_son_adresse_pas_son_motif(): void
    {
        $this->materializeRoleProfile($this->operateur, 'agent', $this->agence);
        activity('Property')->performedOn($this->bien)->causedBy($this->operateur)->withProperties(['reason' => 'INTERNE'])->event('property.archived_bulk')->log('x');

        $ligne = $this->ligne('property.archived_bulk');
        $this->assertSame(self::ADRESSE, $ligne['causer']['email']);
        $this->assertArrayNotHasKey('reason', $ligne['properties']);
    }

    public function test_la_console_lit_tout(): void
    {
        $this->actingAsWithStepUp($this->operateur);
        $this->apiPost("/api/admin/credit-wallets/{$this->agence->id}/adjustments", ['amount' => 5, 'reason' => 'INTERNE-credits'])->assertOk();

        $ligne = collect($this->apiGet('/api/admin/audit?per_page=100')->assertOk()->json('data'))->firstWhere('event', 'super_admin_credits_adjusted');
        $this->assertSame('INTERNE-credits', $ligne['properties']['reason']);
        $export = app(ActivityLogExporter::class)->payloadForQuery(Activity::query()->where('event', 'super_admin_credits_adjusted'), 'x');
        $this->assertStringContainsString('INTERNE-credits', (string) $export['rows'][0]['properties_diff']);
    }

    /** Chaque motif déclaré transmis l'est pour un geste que le code écrit : une faute de frappe ne transmet rien. */
    public function test_les_motifs_transmis_nomment_des_evenements_connus(): void
    {
        $connus = array_merge(...array_values(AuditFamilies::EVENTS));
        $this->assertSame([], array_values(array_diff(array_keys(LectureDeLAgence::MOTIFS_TRANSMIS), $connus)));
    }
}
