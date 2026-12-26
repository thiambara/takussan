<?php

namespace Tests\Feature\Crm;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\Capability;
use App\Models\Enums\TaskStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\Task;
use App\Models\User;
use App\Services\Crm\RelanceDeLaVisite;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Schema;
use Laravel\Sanctum\Sanctum;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-4040 (P350.03) — une tâche garde la visite dont elle est la suite, et la visite dit à son lecteur si une relance
 * est encore ouverte ({@see RelanceDeLaVisite}).
 */
class RelanceDeLaVisiteTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const ECHEANCE = '2027-01-04T09:00:00+00:00';

    private Agency $agence;

    private Customer $client;

    private PropertyVisit $visite;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agence = Agency::factory()->create();
        $this->client = Customer::factory()->create(['agency_id' => $this->agence->id]);
        $this->visite = $this->visiteDe($this->client);
    }

    private function visiteDe(Customer $client): PropertyVisit
    {
        return PropertyVisit::factory()->create([
            'property_id' => Property::factory()->create(['agency_id' => $this->agence->id])->id,
            'customer_id' => $client->id,
            'status' => VisitStatus::Completed,
        ]);
    }

    private function agent(): User
    {
        return $this->agencyAgent($this->agence);
    }

    /** « Créer la relance », comme l'écran l'envoie. */
    private function relancer(array $plus = []): Task
    {
        $id = $this->postJson('/api/tasks', $plus + [
            'title' => 'Relancer après la visite', 'due_at' => self::ECHEANCE,
            'taskable_type' => Customer::class, 'taskable_id' => $this->client->id, 'from_visit_id' => $this->visite->id,
        ])->assertCreated()->json('data.id');

        return Task::query()->findOrFail($id);
    }

    private function relanceLue(?PropertyVisit $visite = null): mixed
    {
        $reponse = $this->getJson('/api/property-visits/'.($visite ?? $this->visite)->id)->assertOk();
        $this->assertArrayHasKey('follow_up_task', $reponse->json('data'));

        return $reponse->json('data.follow_up_task');
    }

    public function test_la_relance_garde_sa_visite_et_la_visite_en_rend_la_date(): void
    {
        Sanctum::actingAs($this->agent());
        $this->assertNull($this->relanceLue());

        $this->assertSame($this->visite->id, $this->relancer()->visit_id);

        $this->assertSame(['due_at' => self::ECHEANCE], $this->relanceLue());
    }

    /** Relance faite, annulée ou supprimée : il n'y en a plus. En cours, elle est encore ouverte. */
    public function test_une_relance_close_ou_supprimee_ne_compte_plus(): void
    {
        Sanctum::actingAs($this->agent());
        $tache = $this->relancer();

        foreach ([[TaskStatus::Done, false], [TaskStatus::InProgress, true], [TaskStatus::Cancelled, false], [TaskStatus::Open, true]] as [$statut, $ouverte]) {
            $this->patchJson("/api/tasks/{$tache->id}", ['status' => $statut->value])->assertOk();
            $this->assertSame($ouverte, $this->relanceLue() !== null, $statut->value);
        }
        $this->deleteJson("/api/tasks/{$tache->id}")->assertNoContent();
        $this->assertNull($this->relanceLue());
    }

    /** Une tâche du même client posée pour autre chose, ou pour une autre visite, n'est pas la relance de celle-ci. */
    public function test_une_autre_tache_du_client_n_est_pas_la_relance_de_la_visite(): void
    {
        Sanctum::actingAs($this->agent());
        $autreVisite = $this->visiteDe($this->client);

        $this->assertNull($this->relancer(['from_visit_id' => null])->visit_id);
        $this->relancer(['from_visit_id' => $autreVisite->id]);

        $this->assertNull($this->relanceLue());
        $this->assertNotNull($this->relanceLue($autreVisite));
    }

    /** Le lien est écrit par le serveur seul : la visite d'un autre client, inconnue, ou un `visit_id` envoyé n'en font aucun. */
    public function test_le_lien_ne_se_forge_pas(): void
    {
        Sanctum::actingAs($this->agent());
        $dUnAutre = $this->visiteDe(Customer::factory()->create(['agency_id' => $this->agence->id]));

        $this->assertNull($this->relancer(['from_visit_id' => $dUnAutre->id])->visit_id);
        $this->assertNull($this->relancer(['from_visit_id' => 999_999_999])->visit_id);
        $tache = $this->relancer(['from_visit_id' => null, 'visit_id' => $this->visite->id]);
        $this->assertNull($tache->visit_id);
        $this->patchJson("/api/tasks/{$tache->id}", ['visit_id' => $this->visite->id, 'from_visit_id' => $this->visite->id])->assertOk();
        $this->assertNull($tache->refresh()->visit_id);
        $this->assertNull($this->relanceLue());

        // Une tâche posée sur le bien n'est pas la relance du client.
        Sanctum::actingAs($this->agencyAdmin($this->agence));
        $this->assertNull($this->relancer(['taskable_type' => Property::class, 'taskable_id' => $this->visite->property_id])->visit_id);
    }

    /** L'auteur qui lit la fiche du client mais pas la visite citée n'y accroche rien. */
    public function test_une_visite_non_lue_ne_fait_aucun_lien(): void
    {
        $autre = Agency::factory()->create();
        $ailleurs = PropertyVisit::factory()->create([
            'property_id' => Property::factory()->create(['agency_id' => $autre->id])->id, 'customer_id' => $this->client->id,
        ]);
        Sanctum::actingAs($this->agent());
        $this->getJson("/api/property-visits/{$ailleurs->id}")->assertForbidden();

        $this->assertNull($this->relancer(['from_visit_id' => $ailleurs->id])->visit_id);
    }

    /** La relance d'un collègue, non lue : la visite dit qu'il y en a une, et n'en rend ni la date ni l'identifiant. */
    public function test_la_relance_non_lue_d_un_collegue_se_dit_sans_date(): void
    {
        Sanctum::actingAs($this->agent());
        $tache = $this->relancer();

        Sanctum::actingAs($this->agentWithout($this->agence, Capability::CrmViewAll));
        $this->getJson("/api/tasks/{$tache->id}")->assertForbidden();
        $this->assertSame(['due_at' => null], $this->relanceLue());

        // La sienne, s'il en pose une, est celle qu'il lit : même plus tardive que celle qu'il ne lit pas.
        $this->relancer(['due_at' => '2027-01-08T09:00:00+00:00']);
        $this->assertSame(['due_at' => '2027-01-08T09:00:00+00:00'], $this->relanceLue());
    }

    /** Comme le compte rendu : clé absente hors du personnel, et jamais en liste. */
    public function test_la_relance_ne_se_rend_ni_au_client_ni_en_liste(): void
    {
        $compte = User::factory()->create();
        $this->client->update(['user_id' => $compte->id]);
        $this->visite->update(['visitor_id' => $compte->id]);
        Sanctum::actingAs($this->agent());
        $this->relancer();
        $this->assertArrayNotHasKey('follow_up_task', $this->getJson('/api/property-visits')->assertOk()->json('data.0'));

        Sanctum::actingAs($compte);
        $this->assertArrayNotHasKey('follow_up_task', $this->getJson("/api/property-visits/{$this->visite->id}")->assertOk()->json('data'));
    }

    /** La visite détruite, la tâche reste, sans lien ; et `down()` rend la table d'avant sans perdre la tâche. */
    public function test_la_colonne_se_vide_avec_la_visite_et_se_retire(): void
    {
        Sanctum::actingAs($this->agent());
        $tache = $this->relancer();
        DB::table('property_visits')->where('id', $this->visite->id)->delete();
        $this->assertNull($tache->refresh()->visit_id);

        $migration = require database_path('migrations/2026_12_26_404000_add_visit_id_to_tasks_table.php');
        $migration->down();
        $this->assertFalse(Schema::hasColumn('tasks', 'visit_id'));
        $this->assertTrue(DB::table('tasks')->where('id', $tache->id)->exists());
        $migration->up();
        $this->assertTrue(Schema::hasColumn('tasks', 'visit_id'));
        $this->assertNull($tache->refresh()->visit_id);
    }
}
