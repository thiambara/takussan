<?php

namespace Tests\Feature\Crm;

use App\Models\Agency;
use App\Models\AgencyRole;
use App\Models\Customer;
use App\Models\Enums\Capability;
use App\Models\Enums\RelationshipStatus;
use App\Models\Enums\RelationshipType;
use App\Models\Lease;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-591 AC3 — le référent d'un client est du personnel de l'agence du client, et le désigner
 * exige `crm.assign`. `exists:users,id` acceptait n'importe quel compte de la plateforme.
 */
class PrimaryContactScopeTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $agent;

    private Customer $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->agent = $this->member('agent', $this->agency);
        $this->customer = Customer::factory()->create([
            'agency_id' => $this->agency->id,
            'added_by_id' => $this->agent->id,
        ]);
    }

    private function member(string $role, Agency $agency): User
    {
        $user = User::factory()->create();
        $this->materializeRoleProfile($user, $role, $agency);

        return $user;
    }

    private function designate(User $as, User $target)
    {
        return $this->actingAsApi($as)->apiPost("/api/customers/{$this->customer->id}/primary-contact", ['user_id' => $target->id]);
    }

    public function test_a_colleague_becomes_the_primary_contact(): void
    {
        $colleague = $this->member('agent', $this->agency);

        $this->designate($this->agent, $colleague)->assertOk();
        $this->assertDatabaseHas('user_customer_relationships', [
            'customer_id' => $this->customer->id,
            'user_id' => $colleague->id,
            'is_primary' => true,
        ]);
    }

    public function test_an_agent_of_another_agency_or_a_landlord_of_this_one_is_refused(): void
    {
        $this->designate($this->agent, $this->member('agent', Agency::factory()->create()))
            ->assertStatus(422)->assertJsonValidationErrors('user_id');
        $this->designate($this->agent, $this->member('owner', $this->agency))
            ->assertStatus(422)->assertJsonValidationErrors('user_id');

        $this->assertDatabaseCount('user_customer_relationships', 0);
    }

    public function test_without_crm_assign_it_is_a_403(): void
    {
        $role = AgencyRole::factory()
            ->withCapabilities([Capability::CrmViewAll])
            ->create(['agency_id' => $this->agency->id]);
        AgentProfile::query()->where('user_id', $this->agent->id)->update(['agency_role_id' => $role->id]);

        $this->designate($this->agent, $this->member('agent', $this->agency))->assertForbidden();
    }

    /** Un agent sans `crm.view_all`, désigné référent par l'agent qui a ajouté la fiche. */
    private function referentSansVue(): User
    {
        $referent = $this->agentWithout($this->agency, Capability::CrmViewAll);
        $this->designate($this->agent, $referent)->assertOk();

        return $referent;
    }

    private function assertLitLaFiche(User $user, bool $attendu): void
    {
        $this->actingAsApi($user)->getJson("/api/customers/{$this->customer->id}")->assertStatus($attendu ? 200 : 403);
        $this->assertSame($attendu ? [$this->customer->id] : [], $this->getJson('/api/customers?fields[customers]=id')->assertOk()->json('data.*.id'));
    }

    /** TCK-3701 (P309.05) — ADR-0031, amendement du 2026-12-25, point 2 : le référent en titre, et lui seul, fiche et liste. */
    public function test_le_referent_en_titre_lit_la_fiche_jusqu_a_ce_qu_il_soit_remplace(): void
    {
        $collegue = $this->agentWithout($this->agency, Capability::CrmViewAll);
        $this->assertLitLaFiche($collegue, false);

        $referent = $this->referentSansVue();
        $this->assertLitLaFiche($referent, true);

        $this->designate($this->agent, $collegue)->assertOk();
        $this->assertLitLaFiche($referent, false);
        $this->assertLitLaFiche($collegue, true);
    }

    /** ADR-0031, amendement du 2026-12-25, point 2 — décision du porteur : le référent en titre modifie aussi la fiche. */
    public function test_le_referent_en_titre_modifie_la_fiche_jusqu_a_ce_qu_il_soit_remplace(): void
    {
        $collegue = $this->agentWithout($this->agency, Capability::CrmViewAll);
        $referent = $this->referentSansVue();
        $modifier = fn (User $user, string $prenom) => $this->actingAsApi($user)->putJson("/api/customers/{$this->customer->id}", ['first_name' => $prenom]);

        $modifier($collegue, 'Coumba')->assertForbidden();
        $modifier($referent, 'Awa')->assertOk();
        $this->assertSame('Awa', $this->customer->fresh()->first_name);

        $this->designate($this->agent, $collegue)->assertOk();
        $modifier($referent, 'Fatou')->assertForbidden();
        $this->assertSame('Awa', $this->customer->fresh()->first_name);
    }

    public function test_un_referent_suspendu_ou_parti_ne_lit_plus_la_fiche(): void
    {
        $referent = $this->referentSansVue();
        $profil = AgentProfile::query()->where('user_id', $referent->id)->firstOrFail();

        $profil->update(['status' => 'suspended']);
        $this->actingAsApi($referent->fresh())->getJson("/api/customers/{$this->customer->id}")->assertForbidden();

        $profil->update(['status' => 'active']);
        $this->assertLitLaFiche($referent->fresh(), true);
        $profil->delete();
        $this->actingAsApi($referent->fresh())->getJson("/api/customers/{$this->customer->id}")->assertForbidden();
    }

    /** TCK-2757 — le référent qui est le client de la fiche ne lit pas ce que l'agence écrit de lui. */
    public function test_le_referent_sujet_de_la_fiche_ne_la_lit_pas(): void
    {
        $referent = $this->referentSansVue();
        $this->customer->update(['user_id' => $referent->id]);

        $this->actingAsApi($referent)->getJson("/api/customers/{$this->customer->id}")->assertForbidden();
    }

    /** TCK-3701 — une tâche confiée n'ouvre pas la fiche, et la liste du personnel dit qui ne la lit pas. */
    public function test_la_liste_du_personnel_dit_qui_lit_la_fiche_et_la_tache_ne_l_ouvre_pas(): void
    {
        $referent = $this->referentSansVue();
        $assigne = $this->agentWithout($this->agency, Capability::CrmViewAll);
        $avecVue = $this->member('agent', $this->agency);
        $this->actingAsApi($this->agent)->postJson('/api/tasks', [
            'title' => 'Rappeler', 'taskable_type' => Customer::class, 'taskable_id' => $this->customer->id, 'assigned_to_id' => $assigne->id,
        ])->assertCreated();
        $this->assertLitLaFiche($assigne, false);

        $lecteurs = fn (User $lecteur, int $fiche): array => $this->actingAsApi($lecteur)
            ->getJson("/api/agencies/{$this->agency->id}/members?filter[role]=agent&filter[assignable]=1&reads_customer={$fiche}")
            ->assertOk()->collect('data')->pluck('reads_customer', 'id')->all();
        $attendus = [$this->agent->id => true, $referent->id => true, $avecVue->id => true, $assigne->id => false];

        $admin = $this->member('agency_admin', $this->agency);
        $this->assertEquals($attendus, $lecteurs($admin, $this->customer->id));
        $this->assertEquals($attendus + [$admin->id => true], $lecteurs($this->agent, $this->customer->id), 'attribution sans administrer l\'agence');

        // Une fiche inconnue, ou que l'appelant ne lit pas : aucun verdict.
        $ailleurs = Customer::factory()->create(['agency_id' => Agency::factory()->create()->id]);
        foreach ([$ailleurs->id, 999_999_999] as $fiche) {
            $this->assertSame([null], array_values(array_unique($lecteurs($admin, $fiche))));
        }
    }

    private function ficheDontIlEstLeReferent(User $referent): Customer
    {
        $fiche = Customer::factory()->create(['agency_id' => $this->agency->id, 'added_by_id' => $this->agent->id]);
        $fiche->relationships()->create([
            'user_id' => $referent->id, 'relationship_type' => RelationshipType::AgentClient, 'is_primary' => true, 'status' => RelationshipStatus::Active,
        ]);

        return $fiche;
    }

    /** TCK-3701 — les champs réservés d'une fiche dont il est le référent n'ouvrent pas ceux de la suivante. */
    public function test_le_verdict_du_referent_ne_deteint_pas_sur_les_autres_fiches_de_la_page(): void
    {
        $referent = $this->agentWithout($this->agency, Capability::CrmViewAll);
        $attendus = [];
        foreach ([false, true, false, true] as $sien) {
            $fiche = $sien ? $this->ficheDontIlEstLeReferent($referent) : Customer::factory()->create(['agency_id' => $this->agency->id, 'added_by_id' => $this->agent->id]);
            Lease::factory()->create(['agency_id' => $this->agency->id, 'tenant_id' => $fiche->id]);
            $attendus[$fiche->id] = $sien;
        }

        $lus = $this->actingAsApi($referent)->getJson('/api/leases?include=tenant')->assertOk()->collect('data')
            ->mapWithKeys(fn (array $bail): array => [$bail['tenant']['id'] => array_key_exists('emergency_contact_name', $bail['tenant'])])->all();

        $this->assertEquals($attendus, $lus);
    }

    /** TCK-3701 — les référents d'une page se lisent en une requête. */
    public function test_la_liste_du_referent_ne_coute_pas_une_requete_par_fiche(): void
    {
        $referent = $this->agentWithout($this->agency, Capability::CrmViewAll);
        $cout = function () use ($referent): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->actingAsApi($referent)->getJson('/api/customers?include=documents')->assertOk();
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        };
        $this->ficheDontIlEstLeReferent($referent);
        $cout();
        $une = $cout();
        foreach (range(1, 4) as $_) {
            $this->ficheDontIlEstLeReferent($referent);
        }

        $this->assertSame($une, $cout());
    }

    /** TCK-3703 (P309.06) — un compte absent rendait deux messages, un compte étranger un seul. */
    public function test_un_compte_absent_recoit_la_reponse_d_un_compte_etranger(): void
    {
        $etranger = $this->member('agent', Agency::factory()->create());
        $absent = User::factory()->make()->forceFill(['id' => 999_999_999]);

        $deLEtranger = $this->designate($this->agent, $etranger)->assertUnprocessable();
        $deLAbsent = $this->designate($this->agent, $absent)->assertUnprocessable();

        $this->assertSame($deLEtranger->json(), $deLAbsent->json());
    }
}
