<?php

namespace Tests\Feature\Api\Admin;

use App\Models\Agency;
use App\Models\AgencySubscription;
use App\Models\AgencyUpgradeRequest;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\AgencySubscriptionStatus;
use App\Models\Enums\AgencyUpgradeRequestStatus;
use App\Models\Enums\KycDossierStatus;
use App\Models\Enums\PlatformProfileLevel;
use App\Models\KycDossier;
use App\Models\Plan;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\ServiceProviderAgencyCollaboration;
use App\Models\Profiles\ServiceProviderProfile;
use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Spatie\Activitylog\Models\Activity;
use Tests\Support\OperateursPlateforme;
use Tests\TestCase;

/**
 * TCK-144 — Agency moderation lifecycle (suspend / reinstate ; TCK-3080 : plus de verify / unverify) and
 * activity-log emission. TCK-3080 — la liste lisible d'un coup d'œil (KYC, plan, passage, revenu), par niveau.
 */
class AgencyModerationTest extends TestCase
{
    use OperateursPlateforme;
    use RefreshDatabase;

    public function test_index_returns_paginated_list_for_super_admin(): void
    {
        $this->actingAsRole('super_admin');
        Agency::factory()->count(3)->create();

        $this->getJson('/api/admin/agencies')
            ->assertOk()
            ->assertJsonStructure([
                'data' => [['id', 'name', 'status', 'is_verified']],
                'meta' => ['total', 'current_page'],
            ])
            ->assertJsonPath('meta.total', fn ($v) => $v >= 3);
    }

    public function test_index_exposes_summary_counts_and_last_activity(): void
    {
        Carbon::setTestNow('2026-02-01 00:00:00');
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create([
            'name' => 'Synthese Immo',
            'created_at' => '2026-01-15 10:00:00',
            'updated_at' => '2026-02-01 10:00:00',
        ]);

        User::factory()->withAgentProfile($agency)->create();
        User::factory()->withOwnerProfile($agency)->create();
        Property::factory()->count(2)->create([
            'agency_id' => $agency->id,
            'updated_at' => '2026-03-05 12:00:00',
        ]);

        $this->getJson('/api/admin/agencies?filter[search]=Synthese&fields[agencies]=id,name,slug,status,created_at,properties_count,members_count,last_activity_at,logo_url')
            ->assertOk()
            ->assertJsonPath('data.0.name', 'Synthese Immo')
            ->assertJsonPath('data.0.properties_count', 2)
            ->assertJsonPath('data.0.members_count', 2)
            ->assertJsonPath('data.0.logo_url', null)
            ->assertJsonPath('data.0.created_at', '2026-01-15T10:00:00+00:00')
            ->assertJsonPath('data.0.last_activity_at', '2026-03-05T12:00:00+00:00');

        Carbon::setTestNow();
    }

    /**
     * P328.05 (TCK-3800) — « Membres » compte les personnes de `User::scopeMembreDe()`, celles de l'onglet Équipe :
     * agent, bailleur ou administrateur, sans regard au statut, une fois chacune ; ni prestataire, ni compte supprimé.
     */
    public function test_la_colonne_membres_compte_les_personnes_de_l_onglet_equipe(): void
    {
        $this->actingAsRole('super_admin');
        [$adminSeul, $peuplee, $vide] = [
            Agency::factory()->create(['name' => 'Membres Un']),
            Agency::factory()->create(['name' => 'Membres Trois']),
            Agency::factory()->create(['name' => 'Membres Zero']),
        ];
        AgencyAdminProfile::factory()->create(['agency_id' => $adminSeul->id]);

        AgentProfile::factory()->inactive()->create(['agency_id' => $peuplee->id]);
        $this->assertDatabaseHas('agent_profiles', ['agency_id' => $peuplee->id, 'status' => 'inactive']);
        User::factory()->withOwnerProfile($peuplee)->create();
        $deuxProfils = User::factory()->withOwnerProfile($peuplee)->create();
        AgencyAdminProfile::factory()->create(['agency_id' => $peuplee->id, 'user_id' => $deuxProfils->id]);
        // Hors du compte : un prestataire, un compte supprimé, un profil retiré, un brouillon sans compte.
        ServiceProviderAgencyCollaboration::query()->create([
            'service_provider_profile_id' => ServiceProviderProfile::factory()->create()->id,
            'agency_id' => $peuplee->id, 'status' => 'active', 'started_at' => now()->subMonth(),
        ]);
        User::factory()->withAgentProfile($peuplee)->create()->delete();
        AgentProfile::factory()->create(['agency_id' => $peuplee->id])->delete();
        AgentProfile::factory()->draft()->create(['agency_id' => $peuplee->id]);

        $liste = fn (string $sort): array => collect($this->getJson("/api/admin/agencies?filter[search]=Membres&sort={$sort}")->assertOk()->json('data'))
            ->pluck('members_count', 'name')->all();

        $this->assertSame(['Membres Trois' => 3, 'Membres Un' => 1, 'Membres Zero' => 0], $liste('-members_count'));
        $this->assertSame(['Membres Zero' => 0, 'Membres Un' => 1, 'Membres Trois' => 3], $liste('members_count'));
        foreach ([[$adminSeul, 1], [$peuplee, 3], [$vide, 0]] as [$agence, $attendu]) {
            $this->getJson("/api/admin/agencies/{$agence->id}/team")->assertOk()->assertJsonPath('meta.total', $attendu);
        }
    }

    public function test_index_filters_by_created_range_and_sorts_by_volume(): void
    {
        Carbon::setTestNow('2026-06-01');
        $this->actingAsRole('super_admin');

        $low = Agency::factory()->create([
            'name' => 'Volume Low',
            'created_at' => '2026-05-10 00:00:00',
        ]);
        $high = Agency::factory()->create([
            'name' => 'Volume High',
            'created_at' => '2026-05-11 00:00:00',
        ]);
        Agency::factory()->create([
            'name' => 'Volume Old',
            'created_at' => '2026-03-01 00:00:00',
        ]);
        Property::factory()->count(1)->create(['agency_id' => $low->id]);
        Property::factory()->count(3)->create(['agency_id' => $high->id]);

        $response = $this->getJson('/api/admin/agencies?filter[search]=Volume&filter[created_from]=2026-05-01&filter[created_to]=2026-05-31&sort=-properties_count')
            ->assertOk();

        $this->assertSame(['Volume High', 'Volume Low'], collect($response->json('data'))->pluck('name')->all());

        Carbon::setTestNow();
    }

    /**
     * TCK-390 — la tuile « Vérifiées » de l'accueil ne pouvait mener nulle part : ce
     * contrôleur n'emprunte pas `HasQueryBuilder` et ignorait `filter[is_verified]` en
     * silence, alors même que `Agency::$requestFilterable` le déclare. Une liste de
     * filtrables sur le MODÈLE ne dit rien de ce qu'un contrôleur donné honore.
     */
    public function test_index_filters_by_verification_flag(): void
    {
        $this->actingAsRole('super_admin');

        Agency::factory()->create(['name' => 'Verif Oui', 'is_verified' => true]);
        Agency::factory()->create(['name' => 'Verif Non', 'is_verified' => false]);

        $noms = fn (string $qs): array => collect(
            $this->getJson("/api/admin/agencies?filter[search]=Verif&{$qs}")->assertOk()->json('data')
        )->pluck('name')->sort()->values()->all();

        $this->assertSame(['Verif Oui'], $noms('filter[is_verified]=1'));
        $this->assertSame(['Verif Non'], $noms('filter[is_verified]=0'));
        $this->assertSame(['Verif Oui'], $noms('filter[is_verified]=true'));
        $this->assertSame(['Verif Non'], $noms('filter[is_verified]=false'));

        // L'absence du paramètre ne filtre rien...
        $this->assertSame(['Verif Non', 'Verif Oui'], $noms('sort=name'));
        // ...et une valeur non booléenne non plus : le repli est celui de `filter.status`.
        $this->assertSame(['Verif Non', 'Verif Oui'], $noms('filter[is_verified]=nawak'));
    }

    public function test_suspend_sets_status_suspended_without_touching_verification(): void
    {
        $this->actingAsRole('super_admin');
        $agency = Agency::factory()->create([
            'status' => AgencyStatus::Active,
            'is_verified' => true,
            'verified_at' => now(),
        ]);

        $this->postJson("/api/admin/agencies/{$agency->id}/suspend", ['reason' => 'Enquête en cours (TCK-600 : motif requis).'])
            ->assertOk()
            ->assertJsonPath('data.status', 'suspended')
            ->assertJsonPath('data.is_verified', true);

        $agency->refresh();
        $this->assertSame(AgencyStatus::Suspended, $agency->status);
        $this->assertTrue($agency->is_verified);

        $this->assertTrue(
            Activity::query()->where('event', 'super_admin_agency_suspended')
                ->where('subject_id', $agency->id)
                ->exists(),
        );
    }

    /**
     * TCK-3080 (AC2, AC10) — ce que chaque niveau lit de la liste. Le `viewer` et le `support` reçoivent `kyc` RÉDUIT
     * (une agence au dossier soumis se lit `not_verified`, sans `dossier_id` ni `submitted_at`), `plan` et
     * `revenue_30d`, mais ni `pending_upgrade` ni `meta.counts.upgrade_pending` / `kyc_to_review` : clés ABSENTES.
     */
    public function test_chaque_niveau_lit_la_liste_a_sa_mesure(): void
    {
        $soumise = $this->agenceAuKyc(KycDossierStatus::Submitted, ['name' => 'Soumise']);
        $this->passageEnCours($soumise);
        $this->abonnement($soumise, AgencySubscriptionStatus::Active);

        foreach ([PlatformProfileLevel::Viewer, PlatformProfileLevel::Support] as $niveau) {
            $this->agirEnOperateur($niveau);
            $reponse = $this->getJson('/api/admin/agencies?filter[search]=Soumise')->assertOk();
            $this->assertSame(['state' => 'not_verified', 'expires_at' => null], $reponse->json('data.0.kyc'), $niveau->value);
            $this->assertSame('essentiel', $reponse->json('data.0.plan.code'));
            $this->assertSame('0.00', $reponse->json('data.0.revenue_30d'));
            $reponse->assertJsonMissingPath('data.0.pending_upgrade')
                ->assertJsonMissingPath('meta.counts.upgrade_pending')
                ->assertJsonMissingPath('meta.counts.kyc_to_review')
                ->assertJsonPath('meta.counts.suspended', 0);

            $this->getJson('/api/admin/agencies?filter[upgrade]=pending')->assertStatus(422);
            $this->getJson('/api/admin/agencies?filter[kyc]=to_review')->assertStatus(422);
            $this->getJson('/api/admin/agencies?filter[kyc]=missing')->assertStatus(422);
            $this->getJson('/api/admin/agencies?filter[kyc]=expiring')->assertOk();
        }

        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $reponse = $this->getJson('/api/admin/agencies?filter[search]=Soumise')->assertOk();
        $this->assertSame('submitted', $reponse->json('data.0.kyc.state'));
        $this->assertNotNull($reponse->json('data.0.kyc.dossier_id'));
        $this->assertNotNull($reponse->json('data.0.kyc.submitted_at'));
        $this->assertNotNull($reponse->json('data.0.pending_upgrade.id'));
        $reponse->assertJsonPath('meta.counts.upgrade_pending', 1)->assertJsonPath('meta.counts.kyc_to_review', 1);
    }

    /**
     * TCK-3080 (AC3) — `filter[kyc]=to_review` rend exactement les dossiers soumis ; `sort=attention` (le défaut)
     * range KYC soumis, puis passage en cours, puis essai qui finit, puis les autres ; deux pages ne se répètent pas.
     */
    public function test_le_tri_attention_et_les_filtres_d_attention(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $autres = Agency::factory()->count(3)->create();
        $essai = Agency::factory()->create();
        $this->abonnement($essai, AgencySubscriptionStatus::Trialing, now()->addDays(3));
        $passage = Agency::factory()->create();
        $this->passageEnCours($passage);
        $kyc = $this->agenceAuKyc(KycDossierStatus::Submitted);
        $this->agenceAuKyc(KycDossierStatus::Verified);

        $this->assertSame([$kyc->id], array_column($this->getJson('/api/admin/agencies?filter[kyc]=to_review')->assertOk()->json('data'), 'id'));
        $this->assertSame([$passage->id], array_column($this->getJson('/api/admin/agencies?filter[upgrade]=pending')->json('data'), 'id'));
        $this->assertSame([$essai->id], array_column($this->getJson('/api/admin/agencies?filter[trial_ending]=7')->json('data'), 'id'));
        $this->assertSame([$essai->id], array_column($this->getJson('/api/admin/agencies?filter[plan]=essentiel')->json('data'), 'id'));
        $this->assertCount(5, $this->getJson('/api/admin/agencies?filter[kyc]=missing')->json('data'));
        $this->getJson('/api/admin/agencies?sort=unguard')->assertStatus(422);
        $this->getJson('/api/admin/agencies?filter[kyc]=nawak')->assertStatus(422);

        $ids = array_column($this->getJson('/api/admin/agencies?per_page=100')->json('data'), 'id');
        $this->assertSame([$kyc->id, $passage->id, $essai->id], array_slice($ids, 0, 3));
        $this->getJson('/api/admin/agencies')->assertJsonPath('meta.counts.trial_ending', 1);

        $page1 = array_column($this->getJson('/api/admin/agencies?per_page=4&page=1')->json('data'), 'id');
        $page2 = array_column($this->getJson('/api/admin/agencies?per_page=4&page=2')->json('data'), 'id');
        $this->assertSame([], array_intersect($page1, $page2));
        $this->assertCount(7, [...$page1, ...$page2]);
        $this->assertCount(3, $autres);
    }

    /** TCK-3080 — la recherche s'étend au NINEA et au RCCM. */
    public function test_la_recherche_trouve_le_ninea_et_le_rccm(): void
    {
        $this->agirEnOperateur(PlatformProfileLevel::SuperAdmin);
        $cible = Agency::factory()->create(['ninea' => '009876543', 'rccm' => 'SN-DKR-2024-B-1234']);
        Agency::factory()->create();

        $this->assertSame([$cible->id], array_column($this->getJson('/api/admin/agencies?filter[search]=98765')->json('data'), 'id'));
        $this->assertSame([$cible->id], array_column($this->getJson('/api/admin/agencies?filter[search]=sn-dkr-2024')->json('data'), 'id'));
    }

    private function agenceAuKyc(KycDossierStatus $statut, array $attributs = []): Agency
    {
        $agence = Agency::factory()->create($attributs + ['is_verified' => $statut === KycDossierStatus::Verified]);
        KycDossier::query()->create([
            'subject_type' => Agency::class,
            'subject_id' => $agence->id,
            'status' => $statut,
            'submitted_at' => now()->subDays(2),
            'expires_at' => $statut === KycDossierStatus::Verified ? now()->addYear() : null,
        ]);

        return $agence;
    }

    private function passageEnCours(Agency $agence): AgencyUpgradeRequest
    {
        return AgencyUpgradeRequest::factory()->create([
            'agency_id' => $agence->id,
            'status' => AgencyUpgradeRequestStatus::Pending,
            'submitted_at' => now()->subDay(),
        ]);
    }

    private function abonnement(Agency $agence, AgencySubscriptionStatus $statut, mixed $finEssai = null): AgencySubscription
    {
        $plan = Plan::query()->firstOrCreate(['code' => 'essentiel'], [
            'label' => 'Essentiel', 'monthly_price_xof' => 10000, 'platform_fee_pct' => 3, 'trial_days' => 0,
            'limits' => ['max_active_listings' => 40], 'is_active' => true, 'sort_order' => 1,
        ]);

        return AgencySubscription::query()->create([
            'agency_id' => $agence->id,
            'plan_id' => $plan->id,
            'status' => $statut,
            'trial_ends_at' => $finEssai,
            'current_period_start' => now()->subDays(3),
            'current_period_end' => now()->addDays(27),
        ]);
    }
}
