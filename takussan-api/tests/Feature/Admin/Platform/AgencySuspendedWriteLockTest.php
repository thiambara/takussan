<?php

namespace Tests\Feature\Admin\Platform;

use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\BankStatement;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\Capability;
use App\Models\Payout;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use App\Services\Membership\MembershipCapabilityResolver;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\TestCase;

/**
 * TCK-600 (ADR-0048 §3-4) — AC4 : une agence suspendue se lit et s'exporte, elle ne s'écrit plus.
 *
 * Deux chemins, chacun éprouvé : `EnsureAgencyWritable` sur l'agence de l'objet écrit, ou du profil
 * actif (423), et le résolveur de capacités.
 */
class AgencySuspendedWriteLockTest extends TestCase
{
    use FabriqueDemandesEtVisites;
    use RefreshDatabase;

    private Agency $agence;

    protected function setUp(): void
    {
        parent::setUp();
        $this->agence = $this->agence();
    }

    /** AC4. */
    public function test_un_agent_d_une_agence_suspendue_lit_exporte_et_n_ecrit_plus(): void
    {
        $agent = $this->personnel($this->agence);
        $this->suspendre();
        $this->actingAs($agent);

        $this->postJson('/api/properties', ['title' => 'Villa'])
            ->assertStatus(423)
            ->assertJsonPath('code', 'agency.suspended');
        $this->getJson('/api/properties')->assertOk();
        $this->postJson('/api/me/data-exports')->assertSuccessful();
    }

    public function test_l_admin_d_une_agence_suspendue_exporte_ses_donnees_et_ne_modifie_pas_l_agence(): void
    {
        $this->actingAsRole('agency_admin', ['agency' => $this->agence]);
        $this->suspendre();

        $this->getJson('/api/export/customers')->assertOk();
        $this->putJson("/api/agencies/{$this->agence->id}", ['name' => 'Autre nom'])
            ->assertStatus(423)
            ->assertJsonPath('code', 'agency.suspended');
        $this->assertNotSame('Autre nom', $this->agence->fresh()->name);
    }

    /** Le verrou ne vaut que pour `suspended` : une agence `inactive` se remet en conformité. */
    public function test_une_agence_inactive_s_ecrit_encore(): void
    {
        $agent = $this->personnel($this->agence);
        $this->agence->forceFill(['status' => AgencyStatus::Inactive])->save();
        $this->actingAs($agent);

        $this->assertNotSame(423, $this->postJson('/api/properties', ['title' => 'Villa'])->status());
    }

    /**
     * Second chemin : un agent de deux agences, profil actif dans l'agence saine, qui modifie un
     * bien de l'agence suspendue. TCK-3314 (P276.02) — le verrou juge l'agence de l'objet : 423, là où le
     * résolveur de capacités seul rendait 403.
     */
    public function test_un_membre_de_deux_agences_n_ecrit_pas_dans_la_suspendue_depuis_l_autre(): void
    {
        $saine = $this->agence();
        $agent = $this->personnel($this->agence);
        $profilSain = AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $saine->id]);
        $bien = $this->bienDe($this->agence, $agent);
        $this->actingAs($agent->fresh());

        $this->withHeader('X-Profile-Id', "agent:{$profilSain->id}")
            ->patchJson("/api/properties/{$bien->id}", ['title' => 'Avant suspension'])
            ->assertOk();

        $this->suspendre();

        $this->withHeader('X-Profile-Id', "agent:{$profilSain->id}")
            ->patchJson("/api/properties/{$bien->id}", ['title' => 'Après suspension'])
            ->assertStatus(423)
            ->assertJsonPath('code', 'agency.suspended');
        $this->assertSame('Avant suspension', $bien->fresh()->title);
    }

    public function test_le_resolveur_garde_la_lecture_et_l_export_et_refuse_l_ecriture(): void
    {
        $admin = $this->personnel($this->agence, 'agency_admin');
        $resolver = app(MembershipCapabilityResolver::class);
        $this->assertTrue($resolver->allows($admin, Capability::PropertiesCreate, $this->agence));

        $this->suspendre();
        $agence = $this->agence->fresh();

        $this->assertFalse($resolver->allows($admin, Capability::PropertiesCreate, $agence));
        $this->assertFalse($resolver->allows($admin, Capability::TeamInvite, $agence));
        $this->assertFalse($resolver->allows($admin, Capability::PaymentsRecord, $agence));
        $this->assertTrue($resolver->allows($admin, Capability::CrmExport, $agence));
        $this->assertTrue($resolver->allows($admin, Capability::CrmViewAll, $agence));
        $this->assertTrue($resolver->allows($admin, Capability::PaymentsExport, $agence));
    }

    /**
     * TCK-3503 (P291.01 ; ADR-0048, amendement du 2026-12-24) — les lectures gardées par une capacité de geste rendent la
     * même réponse avant et après la suspension : reversements et leur export, rôles, dossier, relevés, tableau de bord,
     * crédits.
     */
    public function test_l_admin_lit_la_meme_chose_avant_et_apres_la_suspension(): void
    {
        $admin = $this->personnel($this->agence, 'agency_admin');
        $lectures = $this->lecturesNommees($admin);
        $this->actingAs($admin);
        $avant = $this->relever($lectures);
        $this->assertSame(array_fill_keys(array_keys($lectures), 200), array_map(fn (array $r): int => $r['statut'], $avant));
        $this->assertSame(1, $avant['reversements']['total']);
        $this->assertSame(1, $avant['export des reversements']['compte']);

        $this->suspendre();

        $this->assertSame($avant, $this->relever($lectures));
    }

    /** TCK-3503 — sans la capacité, la suspension n'ouvre rien : l'agent au rôle système reste refusé. */
    public function test_la_suspension_n_ouvre_aucune_lecture_a_qui_ne_tient_pas_la_capacite(): void
    {
        $lectures = $this->lecturesNommees($this->personnel($this->agence, 'agency_admin'));
        $agent = $this->personnel($this->agence);
        $this->actingAs($agent);
        $avant = $this->relever($lectures);
        $this->assertSame(403, $avant['rôles']['statut']);
        $this->assertSame(403, $avant['dossier']['statut']);
        $this->assertSame(403, $avant['relevés']['statut']);

        $this->suspendre();

        $this->assertSame($avant, $this->relever($lectures));
    }

    /**
     * TCK-3503 — aucun geste ne se rouvre, par aucun des deux chemins : 423 sous l'espace suspendu, et la capacité, les
     * policies d'écriture refusent toujours.
     */
    public function test_les_gestes_des_memes_capacites_restent_fermes_dans_l_agence_suspendue(): void
    {
        $admin = $this->personnel($this->agence, 'agency_admin');
        $releve = BankStatement::factory()->create(['agency_id' => $this->agence->id]);
        $reversement = Payout::factory()->create(['agency_id' => $this->agence->id]);
        $role = AgencyRole::factory()->create(['agency_id' => $this->agence->id, 'is_system' => false]);
        $this->suspendre();
        $this->actingAs($admin);
        $a = $this->agence->id;

        foreach ([
            ['post', '/api/payouts'],
            ['post', "/api/payouts/{$reversement->id}/cancel"],
            ['post', "/api/agencies/{$a}/roles"],
            ['put', "/api/agencies/{$a}/roles/{$role->id}/capabilities"],
            ['post', "/api/agencies/{$a}/kyc/submit"],
            ['post', "/api/agencies/{$a}/bank-statements"],
            ['post', "/api/agencies/{$a}/reconciliation/ignored-payments"],
            ['post', "/api/agencies/{$a}/bank-statement-lines/confirm-batch"],
            ['post', "/api/bank-statements/{$releve->id}/finalize"],
        ] as [$verbe, $chemin]) {
            $this->json($verbe, $chemin)->assertStatus(423)->assertJsonPath('code', 'agency.suspended');
        }

        // Le second chemin, sans le middleware : la règle elle-même refuse.
        $this->assertFalse($admin->can('create', [BankStatement::class, $this->agence->fresh()]));
        $this->assertFalse($admin->can('finalize', $releve->fresh()));
        $this->assertFalse($admin->can('update', $reversement->fresh()));
        $this->assertFalse($admin->can('update', $role->fresh()));
        $this->assertFalse($admin->can('assign', [AgencyRole::class, $this->agence->fresh()]));
        $this->assertFalse($admin->can('updateKyc', $this->agence->fresh()));
    }

    /** TCK-3503 — les écrans : ce que la lecture ouvre se lit à part de ce que l'on peut faire. */
    public function test_les_capacites_rendues_separent_la_lecture_du_geste(): void
    {
        $admin = $this->personnel($this->agence, 'agency_admin');
        $this->actingAs($admin);

        $avant = $this->getJson('/api/me/capabilities')->assertOk()->json('data');
        $this->assertSame($avant['capabilities'], $avant['reading_capabilities']);

        $this->suspendre();

        $apres = $this->getJson('/api/me/capabilities')->assertOk()->json('data');
        $this->assertNotContains('payouts.create', $apres['capabilities']);
        $this->assertNotContains('team.assign_role', $apres['capabilities']);
        $this->assertSame($avant['capabilities'], $apres['reading_capabilities']);
    }

    /** @return array<string, string> */
    private function lecturesNommees(User $admin): array
    {
        $a = $this->agence->id;
        $releve = BankStatement::factory()->create(['agency_id' => $a]);
        $reversement = Payout::factory()->create(['agency_id' => $a]);
        $role = AgencyRole::factory()->create(['agency_id' => $a, 'is_system' => false]);

        return [
            'reversements' => '/api/payouts',
            'reversement' => "/api/payouts/{$reversement->id}",
            'export des reversements' => '/api/export/payouts/count',
            'rôles' => "/api/agencies/{$a}/roles",
            'rôle' => "/api/agencies/{$a}/roles/{$role->id}",
            'porteurs des rôles' => "/api/agencies/{$a}/role-assignments?user_ids={$admin->id}",
            'dossier' => "/api/agencies/{$a}/kyc",
            'relevés' => "/api/agencies/{$a}/bank-statements",
            'relevé' => "/api/bank-statements/{$releve->id}",
            'lignes du relevé' => "/api/bank-statements/{$releve->id}/lines",
            'colonnes des relevés' => "/api/agencies/{$a}/bank-statements/csv-mapping",
            'reste à rapprocher' => "/api/agencies/{$a}/reconciliation/overview",
            'tableau de bord' => '/api/dashboard/agency',
            'crédits' => '/api/credits',
            'solde des crédits' => '/api/credits/balance',
        ];
    }

    /**
     * @param  array<string, string>  $lectures
     * @return array<string, array{statut: int, total: mixed, compte: mixed}>
     */
    private function relever(array $lectures): array
    {
        return array_map(function (string $chemin): array {
            $reponse = $this->getJson($chemin);

            return ['statut' => $reponse->status(), 'total' => $reponse->json('meta.total'), 'compte' => $reponse->json('data.count')];
        }, $lectures);
    }

    private function suspendre(): void
    {
        $this->agence->forceFill(['status' => AgencyStatus::Suspended])->save();
    }
}
