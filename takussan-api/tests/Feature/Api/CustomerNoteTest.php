<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\CustomerNote;
use App\Models\Enums\AgentProfileStatus;
use App\Models\Profiles\AgentProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class CustomerNoteTest extends TestCase
{
    use RefreshDatabase;

    public function test_user_can_create_note_on_own_customer(): void
    {
        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);

        Sanctum::actingAs($user);

        $this->postJson("/api/customers/{$customer->id}/notes", [
            'body' => 'Interested in a 3-bedroom apartment.',
        ])->assertStatus(201)
            ->assertJsonPath('data.body', 'Interested in a 3-bedroom apartment.');

        $this->assertDatabaseHas('customer_notes', [
            'customer_id' => $customer->id,
            'author_id' => $user->id,
        ]);
    }

    public function test_unrelated_user_cannot_create_note(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $owner->id]);

        Sanctum::actingAs($other);

        $this->postJson("/api/customers/{$customer->id}/notes", ['body' => 'Test'])
            ->assertForbidden();
    }

    public function test_user_can_list_notes_for_own_customer(): void
    {
        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);
        CustomerNote::factory()->count(3)->create(['customer_id' => $customer->id, 'author_id' => $user->id]);

        Sanctum::actingAs($user);

        $response = $this->getJson("/api/customers/{$customer->id}/notes")->assertOk();
        $this->assertEquals(3, $response->json('meta.total'));
    }

    public function test_author_can_delete_own_note(): void
    {
        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);
        $note = CustomerNote::factory()->create([
            'customer_id' => $customer->id,
            'author_id' => $user->id,
        ]);

        Sanctum::actingAs($user);

        $this->deleteJson("/api/customers/{$customer->id}/notes/{$note->id}")
            ->assertNoContent();

        $this->assertSoftDeleted('customer_notes', ['id' => $note->id]);
    }

    public function test_non_author_cannot_delete_note(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create(['agency_id' => null]);
        $customer = Customer::factory()->create(['added_by_id' => $owner->id]);
        $note = CustomerNote::factory()->create(['customer_id' => $customer->id, 'author_id' => $owner->id]);

        // other needs access to customer to even reach delete — simulate via agency
        // Since other has no relation to this customer, they get 403 on the customer level
        Sanctum::actingAs($other);
        $this->deleteJson("/api/customers/{$customer->id}/notes/{$note->id}")
            ->assertForbidden();
    }

    /**
     * TCK-3432 (P290.05) — l'auteur ne garde que ce que son appartenance lui laisse (ADR-0031 § 3) :
     * la fiche lui est refusée, sa note aussi.
     */
    #[DataProvider('departs')]
    public function test_un_auteur_qui_n_est_plus_en_poste_n_efface_pas_sa_note(bool $suspendu): void
    {
        [$agent, $profil, $note] = $this->noteDUnAgentEnPoste();
        $suspendu ? $profil->update(['status' => AgentProfileStatus::Suspended]) : $profil->delete();

        Sanctum::actingAs($agent->fresh());

        $this->getJson("/api/customers/{$note->customer_id}")->assertForbidden();
        $this->deleteJson("/api/customers/{$note->customer_id}/notes/{$note->id}")->assertForbidden();

        $this->assertNotSoftDeleted('customer_notes', ['id' => $note->id]);
    }

    /** @return array<string, array{bool}> */
    public static function departs(): array
    {
        return ['profil retiré' => [false], 'profil suspendu' => [true]];
    }

    public function test_un_agent_en_poste_efface_sa_note(): void
    {
        [$agent, , $note] = $this->noteDUnAgentEnPoste();

        Sanctum::actingAs($agent);

        $this->deleteJson("/api/customers/{$note->customer_id}/notes/{$note->id}")->assertNoContent();

        $this->assertSoftDeleted('customer_notes', ['id' => $note->id]);
    }

    /** Lire la fiche n'ouvre pas la note d'un autre : la règle d'auteur reste la seconde condition. */
    public function test_qui_lit_la_fiche_n_efface_pas_la_note_d_un_autre(): void
    {
        $lecteur = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $lecteur->id]);
        $note = CustomerNote::factory()->create(['customer_id' => $customer->id, 'author_id' => User::factory()->create()->id]);

        Sanctum::actingAs($lecteur);

        $this->getJson("/api/customers/{$customer->id}")->assertOk();
        $this->deleteJson("/api/customers/{$customer->id}/notes/{$note->id}")->assertForbidden();

        $this->assertNotSoftDeleted('customer_notes', ['id' => $note->id]);
    }

    /** @return array{User, AgentProfile, CustomerNote} */
    private function noteDUnAgentEnPoste(): array
    {
        $agency = Agency::factory()->create();
        $agent = User::factory()->create();
        $profil = AgentProfile::factory()->create([
            'user_id' => $agent->id, 'agency_id' => $agency->id, 'status' => AgentProfileStatus::Active,
        ]);
        $customer = Customer::factory()->create(['added_by_id' => $agent->id, 'agency_id' => $agency->id]);
        $note = CustomerNote::factory()->create(['customer_id' => $customer->id, 'author_id' => $agent->id]);

        return [$agent, $profil, $note];
    }

    public function test_note_body_is_required(): void
    {
        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);

        Sanctum::actingAs($user);

        $this->postJson("/api/customers/{$customer->id}/notes", [])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['body']);
    }

    /**
     * TCK-978 (P54.03) — `customer_notes.pinned` est `NOT NULL DEFAULT false` : un `null` explicite
     * rend 422 (il rendait 500, `SQLSTATE[23502]`) ; la clé omise prend toujours le défaut.
     */
    public function test_une_note_epinglee_a_null_rend_422(): void
    {
        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);

        Sanctum::actingAs($user);

        $this->postJson("/api/customers/{$customer->id}/notes", ['body' => 'Rappeler lundi.', 'pinned' => null])
            ->assertStatus(422)
            ->assertJsonValidationErrors(['pinned']);

        $this->assertSame(0, CustomerNote::query()->count());
    }

    public function test_une_note_sans_pinned_n_est_pas_epinglee(): void
    {
        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);

        Sanctum::actingAs($user);

        $this->postJson("/api/customers/{$customer->id}/notes", ['body' => 'Rappeler lundi.'])->assertStatus(201);

        $this->assertFalse((bool) CustomerNote::query()->sole()->pinned);
    }

    /**
     * TCK-1842 (P186.03) — l'ordre servi (épinglées d'abord, puis les plus récentes) se départage par
     * l'`id` : le front lit toutes les pages, et deux notes de la même seconde changeaient de page.
     */
    public function test_les_notes_se_departagent_par_l_id(): void
    {
        $user = User::factory()->create();
        $customer = Customer::factory()->create(['added_by_id' => $user->id]);
        $meme = now()->startOfSecond();
        $epinglee = CustomerNote::factory()->create([
            'customer_id' => $customer->id, 'author_id' => $user->id, 'pinned' => true, 'created_at' => $meme->copy()->subDays(3),
        ]);
        $notes = collect(range(1, 4))->map(fn () => CustomerNote::factory()->create([
            'customer_id' => $customer->id, 'author_id' => $user->id, 'pinned' => false, 'created_at' => $meme,
        ]));
        // La vie normale d'une note : une mise à jour déplace sa position physique.
        $notes->last()->update(['body' => 'relue']);
        $notes->get(1)->update(['body' => 'relue aussi']);

        Sanctum::actingAs($user);

        $ids = collect($this->getJson("/api/customers/{$customer->id}/notes")->assertOk()->json('data'))->pluck('id')->all();

        $this->assertSame([$epinglee->id, ...$notes->pluck('id')->sortDesc()->values()->all()], $ids);
    }
}
