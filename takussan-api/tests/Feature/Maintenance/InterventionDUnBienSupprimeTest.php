<?php

namespace Tests\Feature\Maintenance;

use App\Models\AppNotification;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\MaintenanceCategory;
use App\Models\Enums\MaintenanceStatus;
use App\Models\MaintenanceRequest;
use App\Models\Profiles\OwnerProfile;
use App\Models\ServiceProviderBill;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\MaintenanceActors;

/**
 * TCK-3249 (P267.03, ADR-0138) — l'intervention rendue d'un bien supprimé, que le locataire peut encore
 * contester, garde des acteurs jusqu'à sa clôture : l'équipe, le bailleur et le prestataire assigné.
 */
class InterventionDUnBienSupprimeTest extends ApiTestCase
{
    use MaintenanceActors, RefreshDatabase;

    /** @var array<string, mixed> */
    private array $scene;

    private MaintenanceRequest $mr;

    protected function setUp(): void
    {
        parent::setUp();
        $this->scene = $this->maintenanceScenario(MaintenanceStatus::Completed, ['accepted_at' => now()->subDays(3)]);
        $this->scene['agent'] = $this->agentOf($this->scene['agency']);
        $this->mr = $this->scene['mr'];
    }

    private function supprimer(): void
    {
        $this->actingAs($this->scene['landlord']);
        $this->scene['property']->delete();
        $this->assertSame(MaintenanceStatus::Completed, $this->mr->refresh()->status);
    }

    private function contester(): void
    {
        $this->actingAsApi($this->scene['tenant'])
            ->postJson("/api/maintenance-requests/{$this->mr->id}/contest-resolution", ['comment' => 'Toujours une fuite'])
            ->assertOk()->assertJsonPath('data.status', 'in_progress');
    }

    /** La fiche et la liste répondent la même chose. */
    private function assertLit(bool $attendu, User $lecteur): void
    {
        $this->actingAsApi($lecteur)->getJson("/api/maintenance-requests/{$this->mr->id}")->assertStatus($attendu ? 200 : 403);
        $ids = array_column($this->actingAsApi($lecteur)->getJson('/api/maintenance-requests')->assertOk()->json('data'), 'id');
        $this->assertSame($attendu, in_array($this->mr->id, $ids, true), 'la liste contredit la fiche');
    }

    public function test_l_equipe_le_bailleur_et_le_prestataire_lisent_l_intervention_contestee(): void
    {
        $this->supprimer();
        $this->contester();

        foreach (['agent', 'landlord', 'provider', 'tenant'] as $acteur) {
            $this->assertLit(true, $this->scene[$acteur]);
        }

        $this->actingAsApi($this->scene['agent'])->getJson("/api/maintenance-requests/{$this->mr->id}?include=property")
            ->assertOk()->assertJsonPath('data.property.id', $this->scene['property']->id);
    }

    public function test_le_prestataire_la_termine_et_sa_facture_porte_l_agence_et_le_bien(): void
    {
        $this->mr->update(['quote_amount' => 40000, 'quote_currency' => 'XOF', 'quote_decision_at' => now()->subDays(4)]);
        $this->supprimer();
        $this->contester();

        $this->actingAsApi($this->scene['provider'])
            ->putJson("/api/maintenance-requests/{$this->mr->id}/complete", ['resolution_notes' => 'Joint remplacé'])
            ->assertOk()->assertJsonPath('data.status', 'completed');

        $facture = ServiceProviderBill::query()->where('maintenance_request_id', $this->mr->id)->sole();
        $this->assertSame($this->scene['agency']->id, $facture->agency_id);
        $this->assertSame($this->scene['property']->id, $facture->property_id);
        $this->assertContains('maintenance.completed', AppNotification::query()->where('user_id', $this->scene['landlord']->id)->pluck('code')->all());
    }

    /** @return iterable<string, array{0: string}> */
    public static function donneursDOrdre(): iterable
    {
        yield 'le personnel' => ['agent'];
        yield 'le bailleur' => ['landlord'];
    }

    #[DataProvider('donneursDOrdre')]
    public function test_un_donneur_d_ordre_annule_la_contestee(string $acteur): void
    {
        $this->supprimer();
        $this->contester();

        $this->actingAsApi($this->scene[$acteur])
            ->putJson("/api/maintenance-requests/{$this->mr->id}/status", ['status' => 'cancelled', 'reason' => 'Le bien est supprimé'])
            ->assertOk()->assertJsonPath('data.status', 'cancelled');
    }

    #[DataProvider('donneursDOrdre')]
    public function test_un_donneur_d_ordre_clot_la_rendue_puis_seul_le_demandeur_la_lit(string $acteur): void
    {
        $this->supprimer();

        $this->actingAsApi($this->scene[$acteur])
            ->putJson("/api/maintenance-requests/{$this->mr->id}/status", ['status' => 'closed'])
            ->assertOk()->assertJsonPath('data.status', 'closed');

        foreach (['agent', 'landlord', 'provider'] as $lecteur) {
            $this->assertLit(false, $this->scene[$lecteur]);
        }
        $this->assertLit(true, $this->scene['tenant']);
    }

    /** P281.04 (TCK-3369) — la suggestion suit la fiche : ouverte à l'équipe tant que l'intervention vit, fermée ensuite. */
    public function test_la_suggestion_de_prestataires_repond_comme_la_fiche(): void
    {
        $this->mr->update(['category' => MaintenanceCategory::Plumbing]);
        $autre = $this->providerFor($this->scene['agency']);
        $this->supprimer();
        $this->contester();
        $url = "/api/maintenance-requests/{$this->mr->id}/suggested-providers";

        $data = $this->actingAsApi($this->scene['agent'])->getJson($url)->assertOk()->json('data');
        $this->assertContains($autre->id, array_column($data, 'user_id'));
        $this->patchJson("/api/maintenance-requests/{$this->mr->id}", ['assigned_to' => $autre->id])->assertOk();

        foreach (['tenant', 'provider'] as $acteur) {
            $this->actingAsApi($this->scene[$acteur])->getJson($url)->assertForbidden();
        }
        $this->mr->refresh()->update(['status' => MaintenanceStatus::Closed]);
        $this->actingAsApi($this->scene['agent'])->getJson($url)->assertForbidden();
    }

    public function test_agent_parti_autre_prestataire_et_autre_bailleur_restent_refuses(): void
    {
        $parti = $this->agentOf($this->scene['agency']);
        $parti->agentProfiles()->delete();
        $intrus = [$parti, $this->providerFor($this->scene['agency']), $this->landlordOf($this->scene['agency'])];

        $this->supprimer();
        $this->contester();

        foreach ($intrus as $user) {
            $this->assertLit(false, $user);
            $this->actingAsApi($user)
                ->putJson("/api/maintenance-requests/{$this->mr->id}/status", ['status' => 'cancelled', 'reason' => 'Non'])
                ->assertForbidden();
            $this->actingAsApi($user)
                ->putJson("/api/maintenance-requests/{$this->mr->id}/complete", ['resolution_notes' => 'Non'])
                ->assertForbidden();
        }
        $this->assertSame(MaintenanceStatus::InProgress, $this->mr->refresh()->status);
    }

    public function test_le_plafond_du_bailleur_tient_encore(): void
    {
        OwnerProfile::query()->where('user_id', $this->scene['landlord']->id)
            ->where('agency_id', $this->scene['agency']->id)->update(['works_approval_threshold' => 50000]);
        $this->supprimer();
        $this->contester();

        // Le coût est un champ du donneur d'ordre : l'agent le saisit, le plafond du bailleur le retient.
        $this->actingAsApi($this->scene['agent'])
            ->putJson("/api/maintenance-requests/{$this->mr->id}/complete", ['actual_cost' => 90000])
            ->assertStatus(422)->assertJsonPath('code', 'maintenance.actual_cost_needs_owner');
    }

    public function test_une_agence_suspendue_gele_encore_le_prestataire(): void
    {
        $this->supprimer();
        $this->contester();
        $this->scene['agency']->update(['status' => AgencyStatus::Suspended]);

        $this->assertTrue($this->mr->fresh()->lockedForProvider($this->scene['provider']));
    }

    public function test_la_liste_ne_relit_pas_le_bien_ligne_par_ligne(): void
    {
        $compter = function (int $lignes): int {
            foreach (range(1, $lignes) as $_) {
                $bien = $this->scene['property']->replicate(['slug', 'reference_number']);
                $bien->save();
                MaintenanceRequest::factory()->create(['property_id' => $bien->id, 'requester_id' => $this->scene['tenant']->id, 'status' => MaintenanceStatus::Completed]);
                $bien->delete();
            }
            $requete = $this->actingAsApi($this->scene['agent']);
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->assertGreaterThanOrEqual($lignes, count($requete->getJson('/api/maintenance-requests?per_page=100')->assertOk()->json('data')));
            $n = count(DB::getQueryLog());
            DB::disableQueryLog();

            return $n;
        };

        $this->assertSame($compter(1), $compter(9));
    }
}
