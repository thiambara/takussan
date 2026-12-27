<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Enums\CollaboratorRole;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\Profiles\AgentProfile;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyCollaborator;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class PropertyCollaboratorTest extends TestCase
{
    use RefreshDatabase;

    /**
     * TCK-586 — un collaborateur appartient à l'agence du bien. Les cas historiques ajoutaient un
     * `User::factory()` nu, c'est-à-dire n'importe quel compte : c'est le défaut que la règle
     * d'éligibilité ferme. Ils ajoutent désormais un agent de l'agence du bien.
     *
     * @return array{0: User, 1: Property} le bailleur auteur du bien, et le bien de son agence
     */
    private function bienDUnBailleur(): array
    {
        $agence = Agency::factory()->create();
        $bailleur = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $agence->id]);

        return [$bailleur, Property::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $agence->id])];
    }

    /**
     * TCK-2364 (P241.01, ADR-0049 amendé le 2026-10-25) — la part de commission ne s'écrit que par le
     * personnel de l'agence du bien qui tient `leases.create` : les cas du plafond la posent en admin
     * de l'agence, plus en bailleur (403 `property.commission_share_forbidden`).
     */
    private function adminDe(int $agencyId): User
    {
        $admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $agencyId]);

        return $admin;
    }

    private function agentDe(int $agencyId): User
    {
        $agent = User::factory()->create();
        AgentProfile::factory()->create(['user_id' => $agent->id, 'agency_id' => $agencyId]);

        return $agent;
    }

    public function test_owner_can_add_collaborator(): void
    {
        [$owner, $property] = $this->bienDUnBailleur();
        $collaborator = $this->agentDe($property->agency_id);

        Sanctum::actingAs($owner);

        $this->postJson("/api/properties/{$property->id}/collaborators", [
            'user_id' => $collaborator->id,
            'role' => CollaboratorRole::Agent->value,
        ])->assertCreated()
            ->assertJsonPath('data.role', CollaboratorRole::Agent->value);

        $this->assertDatabaseCount('property_collaborators', 1);
    }

    public function test_cannot_add_duplicate_collaborator(): void
    {
        [$owner, $property] = $this->bienDUnBailleur();
        $collaborator = $this->agentDe($property->agency_id);

        PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $collaborator->id,
            'role' => CollaboratorRole::Agent->value,
            'invited_at' => now(),
        ]);

        Sanctum::actingAs($owner);

        $this->postJson("/api/properties/{$property->id}/collaborators", [
            'user_id' => $collaborator->id,
            'role' => CollaboratorRole::Agent->value,
        ])->assertStatus(422);
    }

    public function test_owner_can_list_collaborators(): void
    {
        [$owner, $property] = $this->bienDUnBailleur();

        PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $this->agentDe($property->agency_id)->id,
            'role' => CollaboratorRole::Manager->value,
            'invited_at' => now(),
        ]);

        Sanctum::actingAs($owner);

        $this->getJson("/api/properties/{$property->id}/collaborators")
            ->assertOk()
            ->assertJsonCount(1, 'data');
    }

    public function test_owner_can_update_collaborator_role(): void
    {
        [$owner, $property] = $this->bienDUnBailleur();

        $collab = PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $this->agentDe($property->agency_id)->id,
            'role' => CollaboratorRole::Agent->value,
            'invited_at' => now(),
        ]);

        Sanctum::actingAs($owner);

        $this->putJson("/api/properties/{$property->id}/collaborators/{$collab->id}", [
            'role' => CollaboratorRole::Manager->value,
        ])->assertOk()
            ->assertJsonPath('data.role', CollaboratorRole::Manager->value);
    }

    public function test_owner_can_remove_collaborator(): void
    {
        [$owner, $property] = $this->bienDUnBailleur();

        $collab = PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $this->agentDe($property->agency_id)->id,
            'role' => CollaboratorRole::Agent->value,
            'invited_at' => now(),
        ]);

        Sanctum::actingAs($owner);

        $this->deleteJson("/api/properties/{$property->id}/collaborators/{$collab->id}")
            ->assertNoContent();

        $this->assertDatabaseMissing('property_collaborators', ['id' => $collab->id]);
    }

    public function test_random_user_cannot_access_collaborators(): void
    {
        $property = Property::factory()->create();

        Sanctum::actingAs(User::factory()->create());

        $this->getJson("/api/properties/{$property->id}/collaborators")
            ->assertForbidden();
    }

    public function test_store_rejects_when_total_commission_exceeds_100(): void
    {
        [, $property] = $this->bienDUnBailleur();

        PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $this->agentDe($property->agency_id)->id,
            'role' => CollaboratorRole::Agent->value,
            'commission_share' => 60,
            'invited_at' => now(),
        ]);

        $new = $this->agentDe($property->agency_id);

        Sanctum::actingAs($this->adminDe($property->agency_id));

        $this->postJson("/api/properties/{$property->id}/collaborators", [
            'user_id' => $new->id,
            'role' => CollaboratorRole::Agent->value,
            'commission_share' => 50,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['commission_share']);
    }

    /** TCK-4090 (P86.03) — une part restée sur un « gestionnaire » n'est jamais servie : elle ne prend pas la place d'un agent, et se rejuge s'il le devient. */
    public function test_la_part_d_une_ligne_hors_du_role_agent_ne_prend_pas_de_place(): void
    {
        [, $property] = $this->bienDUnBailleur();
        $gestionnaire = PropertyCollaborator::create([
            'property_id' => $property->id, 'user_id' => $this->agentDe($property->agency_id)->id,
            'role' => CollaboratorRole::Manager->value, 'commission_share' => 60, 'invited_at' => now(),
        ]);
        Sanctum::actingAs($this->adminDe($property->agency_id));

        $this->postJson("/api/properties/{$property->id}/collaborators", [
            'user_id' => $this->agentDe($property->agency_id)->id, 'role' => CollaboratorRole::Agent->value, 'commission_share' => 50,
        ])->assertCreated();
        $this->putJson("/api/properties/{$property->id}/collaborators/{$gestionnaire->id}", ['role' => CollaboratorRole::Agent->value])
            ->assertStatus(422)->assertJsonValidationErrors(['commission_share']);
    }

    public function test_store_allows_boundary_total_commission_of_exactly_100(): void
    {
        [, $property] = $this->bienDUnBailleur();

        PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $this->agentDe($property->agency_id)->id,
            'role' => CollaboratorRole::Agent->value,
            'commission_share' => 60,
            'invited_at' => now(),
        ]);

        $new = $this->agentDe($property->agency_id);

        Sanctum::actingAs($this->adminDe($property->agency_id));

        $this->postJson("/api/properties/{$property->id}/collaborators", [
            'user_id' => $new->id,
            'role' => CollaboratorRole::Agent->value,
            'commission_share' => 40,
        ])->assertCreated();
    }

    public function test_update_rejects_when_total_commission_exceeds_100(): void
    {
        [, $property] = $this->bienDUnBailleur();

        PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $this->agentDe($property->agency_id)->id,
            'role' => CollaboratorRole::Agent->value,
            'commission_share' => 60,
            'invited_at' => now(),
        ]);

        $collab = PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $this->agentDe($property->agency_id)->id,
            'role' => CollaboratorRole::Agent->value,
            'commission_share' => 30,
            'invited_at' => now(),
        ]);

        Sanctum::actingAs($this->adminDe($property->agency_id));

        $this->putJson("/api/properties/{$property->id}/collaborators/{$collab->id}", [
            'commission_share' => 50,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['commission_share']);
    }

    public function test_update_allows_boundary_total_commission_of_exactly_100(): void
    {
        [, $property] = $this->bienDUnBailleur();

        PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $this->agentDe($property->agency_id)->id,
            'role' => CollaboratorRole::Agent->value,
            'commission_share' => 60,
            'invited_at' => now(),
        ]);

        $collab = PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $this->agentDe($property->agency_id)->id,
            'role' => CollaboratorRole::Agent->value,
            'commission_share' => 30,
            'invited_at' => now(),
        ]);

        Sanctum::actingAs($this->adminDe($property->agency_id));

        $this->putJson("/api/properties/{$property->id}/collaborators/{$collab->id}", [
            'commission_share' => 40,
        ])->assertOk();
    }

    public function test_store_commission_cap_runs_inside_transaction(): void
    {
        // Deterministic guarantee that the cap check + insert happen inside a
        // DB transaction — combined with lockForUpdate on the sum, this closes
        // the TOCTOU race between concurrent writers. SQLite does not emit a
        // literal "FOR UPDATE" clause (the grammar strips it), so we instead
        // assert the transaction nesting level at the moment the collaborator
        // row is being created.
        [, $property] = $this->bienDUnBailleur();

        PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $this->agentDe($property->agency_id)->id,
            'role' => CollaboratorRole::Agent->value,
            'commission_share' => 50,
            'invited_at' => now(),
        ]);

        $new = $this->agentDe($property->agency_id);
        $observedLevel = null;

        PropertyCollaborator::creating(function () use (&$observedLevel) {
            $observedLevel = DB::transactionLevel();
        });

        Sanctum::actingAs($this->adminDe($property->agency_id));

        $this->postJson("/api/properties/{$property->id}/collaborators", [
            'user_id' => $new->id,
            'role' => CollaboratorRole::Agent->value,
            'commission_share' => 30,
        ])->assertCreated();

        PropertyCollaborator::flushEventListeners();

        $this->assertNotNull($observedLevel, 'creating hook did not fire');
        $this->assertGreaterThanOrEqual(1, $observedLevel, 'Expected collaborator insert to run inside a DB transaction.');
    }

    // ── TCK-586, §5 — éligibilité des collaborateurs (AC8) ─────────────────────────────────────

    private function ajouter(Property $property, User $user, CollaboratorRole $role): TestResponse
    {
        return $this->postJson("/api/properties/{$property->id}/collaborators", [
            'user_id' => $user->id,
            'role' => $role->value,
        ]);
    }

    public function test_store_refuse_un_utilisateur_sans_profil_dans_l_agence_du_bien(): void
    {
        [$bailleur, $property] = $this->bienDUnBailleur();
        $tiers = User::factory()->create();

        Sanctum::actingAs($bailleur);

        $this->ajouter($property, $tiers, CollaboratorRole::Agent)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);
        $this->assertDatabaseCount('property_collaborators', 0);
    }

    /** Attrape une règle qui ne vérifierait que « a un profil d'agent », quelque part. */
    public function test_store_refuse_un_agent_d_une_autre_agence(): void
    {
        [$bailleur, $property] = $this->bienDUnBailleur();
        $agentAilleurs = $this->agentDe(Agency::factory()->create()->id);

        Sanctum::actingAs($bailleur);

        $this->ajouter($property, $agentAilleurs, CollaboratorRole::Agent)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);
        $this->assertDatabaseCount('property_collaborators', 0);
    }

    public function test_store_refuse_un_bailleur_de_l_agence_en_role_agent(): void
    {
        [$bailleur, $property] = $this->bienDUnBailleur();
        $autreBailleur = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $autreBailleur->id, 'agency_id' => $property->agency_id]);

        Sanctum::actingAs($bailleur);

        $this->ajouter($property, $autreBailleur, CollaboratorRole::Agent)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);
        $this->ajouter($property, $autreBailleur, CollaboratorRole::Manager)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);
        $this->assertDatabaseCount('property_collaborators', 0);
    }

    /** Attrape une règle trop stricte : l'admin d'agence est du personnel, comme l'agent. */
    public function test_store_accepte_un_agent_et_un_admin_de_l_agence(): void
    {
        [$bailleur, $property] = $this->bienDUnBailleur();
        $agent = $this->agentDe($property->agency_id);
        $admin = User::factory()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $property->agency_id]);

        Sanctum::actingAs($bailleur);

        $this->ajouter($property, $agent, CollaboratorRole::Agent)->assertCreated();
        $this->ajouter($property, $admin, CollaboratorRole::Agent)->assertCreated();
        $this->assertDatabaseCount('property_collaborators', 2);
    }

    /**
     * TCK-1152 (P86.01) — c'est le PERSONNEL de l'agence qui désigne un bailleur en `co_owner` :
     * jusque-là, ce test faisait ajouter l'autre bailleur par le bailleur du bien (201).
     */
    public function test_store_accepte_un_bailleur_de_l_agence_en_co_owner(): void
    {
        [, $property] = $this->bienDUnBailleur();
        $autreBailleur = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $autreBailleur->id, 'agency_id' => $property->agency_id]);

        $admin = User::factory()->withTwoFactor()->create();
        AgencyAdminProfile::factory()->create(['user_id' => $admin->id, 'agency_id' => $property->agency_id]);
        Sanctum::actingAs($admin);

        $this->ajouter($property, $autreBailleur, CollaboratorRole::CoOwner)
            ->assertCreated()
            ->assertJsonPath('data.role', CollaboratorRole::CoOwner->value);
    }

    /**
     * TCK-1152 (P86.01, ADR-0031 §2) — un bailleur, à qui `/api/owners` est refusé, ne désigne pas un
     * autre bailleur de l'agence en `co_owner` ni en `viewer` : la réponse est le 422 d'un compte
     * hors de l'agence, mot pour mot, pour que le refus n'apprenne pas qui est bailleur, et rien de
     * l'autre bailleur n'est rendu. Changer le rôle d'un collaborateur vers `co_owner` suit la même
     * règle.
     */
    public function test_un_bailleur_ne_designe_pas_un_autre_bailleur_de_l_agence(): void
    {
        [$bailleur, $property] = $this->bienDUnBailleur();
        $autreBailleur = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $autreBailleur->id, 'agency_id' => $property->agency_id]);
        $tiers = User::factory()->create();

        Sanctum::actingAs($bailleur);

        $horsAgence = $this->ajouter($property, $tiers, CollaboratorRole::Viewer)->assertStatus(422)->json('errors.user_id');
        foreach ([CollaboratorRole::CoOwner, CollaboratorRole::Viewer] as $role) {
            $reponse = $this->ajouter($property, $autreBailleur, $role)->assertStatus(422);
            $this->assertSame($horsAgence, $reponse->json('errors.user_id'));
            $this->assertStringNotContainsString((string) $autreBailleur->email, $reponse->getContent());
        }
        $this->assertSame(0, $property->collaborators()->count());

        // Le bailleur ajoute toujours un agent de l'agence, mais ne le passe pas en `co_owner`.
        $agent = $this->agentDe($property->agency_id);
        $id = $this->ajouter($property, $agent, CollaboratorRole::Viewer)->assertCreated()->json('data.id');
        $this->putJson("/api/properties/{$property->id}/collaborators/{$id}", ['role' => CollaboratorRole::CoOwner->value])
            ->assertStatus(422);
    }

    public function test_store_refuse_l_agent_d_une_agence_sur_le_bien_d_un_hote(): void
    {
        $bailleur = User::factory()->create();
        $property = Property::factory()->create(['user_id' => $bailleur->id]);
        $agent = $this->agentDe(Agency::factory()->create()->id);

        Sanctum::actingAs($bailleur);

        $this->ajouter($property, $agent, CollaboratorRole::Viewer)
            ->assertStatus(422)
            ->assertJsonValidationErrors(['user_id']);
    }

    public function test_update_refuse_de_passer_un_bailleur_en_role_agent(): void
    {
        [$bailleur, $property] = $this->bienDUnBailleur();
        $autreBailleur = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $autreBailleur->id, 'agency_id' => $property->agency_id]);
        $collab = PropertyCollaborator::create([
            'property_id' => $property->id,
            'user_id' => $autreBailleur->id,
            'role' => CollaboratorRole::CoOwner->value,
            'invited_at' => now(),
        ]);

        Sanctum::actingAs($bailleur);

        $this->putJson("/api/properties/{$property->id}/collaborators/{$collab->id}", [
            'role' => CollaboratorRole::Agent->value,
        ])->assertStatus(422)
            ->assertJsonValidationErrors(['role']);

        $this->assertSame(CollaboratorRole::CoOwner, $collab->fresh()->role);

        // La part de commission seule ne rejuge pas le rôle : le PUT reste ouvert. Une part nulle,
        // parce qu'une part positive hors du rôle `agent` est refusée depuis TCK-1448 (P86.03).
        $this->putJson("/api/properties/{$property->id}/collaborators/{$collab->id}", [
            'commission_share' => 0,
        ])->assertOk();
    }

    /**
     * Le défaut que la règle ferme, mesuré là où il coûte : l'endpoint ANONYME qui rend le
     * téléphone du contact principal. Sans la règle, le tiers devient le plus ancien collaborateur
     * `agent`, et c'est son numéro que la fiche publie.
     */
    public function test_le_contact_public_ne_rend_pas_le_telephone_d_un_tiers(): void
    {
        $agence = Agency::factory()->create();
        // TCK-633 (lot C, tour 2) — les DEUX numéros vérifiés : sans quoi celui du tiers ne
        // sortirait pas même s'il devenait le contact, et le test ne garderait plus rien.
        $bailleur = User::factory()->create(['phone' => '+221770000001', 'phone_verified_at' => now()]);
        OwnerProfile::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $agence->id]);
        $property = Property::factory()->published()->create(['user_id' => $bailleur->id, 'agency_id' => $agence->id]);
        $tiers = User::factory()->create(['phone' => '+221770000002', 'phone_verified_at' => now()]);

        Sanctum::actingAs($bailleur);
        $this->ajouter($property, $tiers, CollaboratorRole::Agent)->assertStatus(422);

        $this->getJson("/api/public/properties/{$property->slug}/contact")
            ->assertOk()
            ->assertJsonPath('data.0.phone', '+221770000001');
    }

    /**
     * TCK-1047 (piste P61.01) — le compte d'un collaborateur sort par la projection
     * d'`IncludedUserResource`, plus `username` (le slug public, que l'écran lit). Sans elle, la
     * ligne `users` sortait entière : 38 clés, `google_id`, `metadata`, `secondary_phone` et
     * `last_login_at` compris, au bailleur comme à tout membre de l'agence.
     */
    private const CLES_DU_COMPTE = ['avatar_url', 'email', 'first_name', 'full_name', 'id', 'last_name', 'phone', 'username'];

    private function clesTriees(array $compte): array
    {
        $cles = array_keys($compte);
        sort($cles);

        return $cles;
    }

    private function collaborateurBavard(Property $property): PropertyCollaborator
    {
        $agent = $this->agentDe($property->agency_id);
        $agent->forceFill([
            'google_id' => 'g-123', 'secondary_phone' => '+221770000099',
            'metadata' => ['note' => 'interne'], 'last_login_at' => now(),
        ])->save();

        return PropertyCollaborator::create([
            'property_id' => $property->id, 'user_id' => $agent->id,
            'role' => CollaboratorRole::Agent->value, 'invited_at' => now(),
        ]);
    }

    public function test_le_bailleur_ne_lit_du_compte_collaborateur_que_la_projection(): void
    {
        [$bailleur, $property] = $this->bienDUnBailleur();
        $this->collaborateurBavard($property);

        Sanctum::actingAs($bailleur);
        $user = $this->getJson("/api/properties/{$property->id}/collaborators")->assertOk()->json('data.0.user');

        $this->assertSame(self::CLES_DU_COMPTE, $this->clesTriees($user));
    }

    public function test_un_agent_de_l_agence_ne_lit_du_compte_collaborateur_que_la_projection(): void
    {
        [, $property] = $this->bienDUnBailleur();
        $this->collaborateurBavard($property);

        Sanctum::actingAs($this->agentDe($property->agency_id));
        $reponse = $this->getJson("/api/properties/{$property->id}/collaborators")->assertOk();

        $this->assertSame(self::CLES_DU_COMPTE, $this->clesTriees($reponse->json('data.0.user')));
        // La ligne elle-même garde sa forme : le front lit `role`, `is_primary`, `commission_share`.
        $reponse->assertJsonPath('data.0.role', CollaboratorRole::Agent->value)
            ->assertJsonPath('data.0.is_primary', false);
    }

    public function test_store_et_update_ne_rendent_du_compte_que_la_projection(): void
    {
        [, $property] = $this->bienDUnBailleur();
        $agent = $this->agentDe($property->agency_id);
        $agent->forceFill(['google_id' => 'g-456'])->save();

        Sanctum::actingAs($this->adminDe($property->agency_id));
        $cree = $this->postJson("/api/properties/{$property->id}/collaborators", [
            'user_id' => $agent->id, 'role' => CollaboratorRole::Agent->value, 'commission_share' => 10,
        ])->assertCreated();
        $this->assertSame(self::CLES_DU_COMPTE, $this->clesTriees($cree->json('data.user')));
        $cree->assertJsonPath('data.commission_share', '10.00');

        $modifie = $this->putJson("/api/properties/{$property->id}/collaborators/{$cree->json('data.id')}", [
            'commission_share' => 5,
        ])->assertOk();
        $this->assertSame(self::CLES_DU_COMPTE, $this->clesTriees($modifie->json('data.user')));
    }
}
