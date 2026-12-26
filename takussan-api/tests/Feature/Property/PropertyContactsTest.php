<?php

namespace Tests\Feature\Property;

use App\Models\Property;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** TCK-633 (lot C, AC12) — trois contacts sur place au plus, joignables, absents de toute ressource. */
class PropertyContactsTest extends TestCase
{
    use RefreshDatabase;

    private User $owner;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        $this->owner = User::factory()->create();
        $this->bien = Property::factory()->create(['user_id' => $this->owner->id, 'agency_id' => null]);
    }

    /** @return list<array<string, mixed>> */
    private function trois(): array
    {
        return [
            ['label' => 'Gardien', 'phone' => '+221770000701', 'has_whatsapp' => true],
            ['label' => null, 'phone' => '+221770000702', 'has_whatsapp' => false],
            ['label' => 'Voisine', 'phone' => '+221770000703'],
        ];
    }

    public function test_le_schema_et_ses_noms(): void
    {
        $index = DB::table('pg_indexes')->where('tablename', 'property_contacts')->pluck('indexname')->all();
        $this->assertContains('property_contacts_property_position_idx', $index);
        $this->assertTrue(DB::table('information_schema.table_constraints')
            ->where('table_name', 'property_contacts')->where('constraint_name', 'property_contacts_property_fk')->exists());
    }

    public function test_remplace_la_liste_et_la_relit_dans_l_ordre(): void
    {
        Sanctum::actingAs($this->owner);

        $this->putJson("/api/properties/{$this->bien->id}/contacts", ['contacts' => $this->trois()])
            ->assertOk()
            ->assertJsonCount(3, 'data')
            ->assertJsonPath('data.0.label', 'Gardien')
            ->assertJsonPath('data.0.has_whatsapp', true)
            ->assertJsonPath('data.1.label', null)
            ->assertJsonPath('data.2.phone', '+221770000703')
            ->assertJsonPath('data.2.has_whatsapp', false)
            ->assertJsonPath('data.2.position', 2);

        $this->putJson("/api/properties/{$this->bien->id}/contacts", ['contacts' => [['phone' => '+221770000704']]])
            ->assertOk()->assertJsonCount(1, 'data');
        $this->assertSame(1, $this->bien->contacts()->count());

        $this->getJson("/api/properties/{$this->bien->id}/contacts")->assertOk()->assertJsonPath('data.0.phone', '+221770000704');

        $this->putJson("/api/properties/{$this->bien->id}/contacts", ['contacts' => []])->assertOk()->assertJsonCount(0, 'data');
        $this->assertSame(0, $this->bien->contacts()->count());
    }

    public function test_plafond_de_trois(): void
    {
        Sanctum::actingAs($this->owner);
        $quatre = [...$this->trois(), ['phone' => '+221770000704']];

        $this->putJson("/api/properties/{$this->bien->id}/contacts", ['contacts' => $quatre])
            ->assertUnprocessable()->assertJsonValidationErrors(['contacts']);
        $this->assertSame(0, $this->bien->contacts()->count());
    }

    public function test_format_joignable(): void
    {
        Sanctum::actingAs($this->owner);

        $this->putJson("/api/properties/{$this->bien->id}/contacts", ['contacts' => [['phone' => '+330612345678']]])
            ->assertUnprocessable()->assertJsonValidationErrors(['contacts.0.phone']);
        $this->putJson("/api/properties/{$this->bien->id}/contacts", ['contacts' => [['phone' => '770000701']]])
            ->assertUnprocessable()->assertJsonValidationErrors(['contacts.0.phone']);
        $this->putJson("/api/properties/{$this->bien->id}/contacts", ['contacts' => [['phone' => '+221770000701', 'label' => str_repeat('a', 61)]]])
            ->assertUnprocessable()->assertJsonValidationErrors(['contacts.0.label']);
    }

    /**
     * P330.03 (ADR-0153) — l'écran n'envoie que la différence : deux personnes, une même lecture, deux contacts différents.
     */
    public function test_deux_contacts_changes_depuis_la_meme_lecture_restent_tous_les_deux(): void
    {
        Sanctum::actingAs($this->owner);
        [$gardien, $sansNom, $voisine] = $this->poser($this->trois());

        $this->changer(['touched_contacts' => [['id' => $gardien, 'phone' => '+221770000711']]])->assertOk();
        $this->changer(['touched_contacts' => [['id' => $voisine, 'label' => ' Voisine du 2e ']], 'removed_contact_ids' => [$sansNom]])
            ->assertOk()->assertJsonCount(2, 'data')
            ->assertJsonPath('data.0.id', $gardien)
            ->assertJsonPath('data.0.label', 'Gardien')
            ->assertJsonPath('data.0.phone', '+221770000711')
            ->assertJsonPath('data.0.has_whatsapp', true)
            ->assertJsonPath('data.1.id', $voisine)
            ->assertJsonPath('data.1.label', 'Voisine du 2e')
            ->assertJsonPath('data.1.phone', '+221770000703');
    }

    public function test_un_numero_remplace_ne_revient_pas_par_l_enregistrement_d_un_ancien_ecran(): void
    {
        $this->bien->update(['status' => 'available', 'visibility' => 'public', 'published_at' => now()]);
        Sanctum::actingAs($this->owner);
        [$gardien] = $this->poser([['label' => 'Gardien', 'phone' => '+221770000701']]);

        $this->changer(['touched_contacts' => [['id' => $gardien, 'phone' => '+221770000711']]])->assertOk();
        $this->changer(['touched_contacts' => [['id' => $gardien, 'label' => 'Gardien de nuit'], ['label' => 'Voisin', 'phone' => '+221770000712']]])
            ->assertOk()->assertJsonPath('data.0.label', 'Gardien de nuit')->assertJsonPath('data.1.position', 1);

        $servis = array_column($this->getJson("/api/public/properties/{$this->bien->slug}/contact")->assertOk()->json('data'), 'phone');
        $this->assertContains('+221770000711', $servis);
        $this->assertContains('+221770000712', $servis);
        $this->assertNotContains('+221770000701', $servis);
    }

    /** Un contact retiré ailleurs ne revient pas par une retouche ; le numéro qu'on vient de lui taper, lui, s'ajoute. */
    public function test_un_contact_retire_ailleurs_ne_revient_que_par_un_numero_tape(): void
    {
        Sanctum::actingAs($this->owner);
        [$gardien, $sansNom] = $this->poser($this->trois());

        $this->changer(['removed_contact_ids' => [$gardien, $sansNom]])->assertOk()->assertJsonCount(1, 'data');
        $this->changer(['removed_contact_ids' => [$gardien]])->assertOk()->assertJsonCount(1, 'data');
        $this->changer(['touched_contacts' => [['id' => $gardien, 'label' => 'Concierge']]])->assertOk()->assertJsonCount(1, 'data');
        $this->changer(['touched_contacts' => [['id' => $gardien, 'label' => 'Concierge', 'phone' => '+221770000711']]])
            ->assertOk()->assertJsonCount(2, 'data')->assertJsonPath('data.1.phone', '+221770000711');
    }

    /** La réponse perdue, l'envoi rejoué : le même contact ne se crée pas deux fois. */
    public function test_le_meme_ajout_rejoue_n_ajoute_rien(): void
    {
        Sanctum::actingAs($this->owner);
        $ajout = ['touched_contacts' => [['label' => 'Gardien', 'phone' => '+221770000701', 'has_whatsapp' => true]]];

        $this->changer($ajout)->assertOk()->assertJsonCount(1, 'data');
        $this->changer($ajout)->assertOk()->assertJsonCount(1, 'data');
    }

    public function test_le_plafond_de_trois_se_juge_apres_la_difference(): void
    {
        Sanctum::actingAs($this->owner);
        [$gardien] = $this->poser($this->trois());
        $ajout = ['label' => null, 'phone' => '+221770000704'];

        $this->changer(['touched_contacts' => [['id' => $gardien, 'label' => 'Concierge'], $ajout]])
            ->assertUnprocessable()->assertJsonValidationErrors(['touched_contacts']);
        $this->assertSame('Gardien', $this->bien->contacts()->first()->label, 'refusée, la différence n\'écrit rien');
        $this->changer(['touched_contacts' => [$ajout], 'removed_contact_ids' => [$gardien]])->assertOk()->assertJsonCount(3, 'data');
    }

    public function test_la_difference_se_valide(): void
    {
        Sanctum::actingAs($this->owner);
        [$gardien] = $this->poser($this->trois());

        $this->changer(['touched_contacts' => [['label' => 'Sans numéro']]])->assertJsonValidationErrors(['touched_contacts.0.phone']);
        $this->changer(['touched_contacts' => [['id' => $gardien, 'phone' => '']]])->assertJsonValidationErrors(['touched_contacts.0.phone']);
        $this->changer(['touched_contacts' => [['id' => $gardien, 'phone' => '+330612345678']]])->assertJsonValidationErrors(['touched_contacts.0.phone']);
        $this->changer(['touched_contacts' => [['id' => $gardien, 'label' => 'x']], 'removed_contact_ids' => [$gardien]])
            ->assertJsonValidationErrors(['touched_contacts.0.id']);
        $this->changer(['contacts' => [], 'removed_contact_ids' => [$gardien]])->assertJsonValidationErrors(['contacts']);
        $this->changer([])->assertJsonValidationErrors(['contacts']);
        $this->assertSame(3, $this->bien->contacts()->count());

        Sanctum::actingAs(User::factory()->create());
        $this->changer(['removed_contact_ids' => [$gardien]])->assertForbidden();
    }

    /** L'identifiant d'un contact d'une autre annonce ne désigne rien ici. */
    public function test_un_contact_d_une_autre_annonce_n_est_pas_touche(): void
    {
        $autre = Property::factory()->create(['user_id' => User::factory()->create()->id, 'agency_id' => null])
            ->contacts()->create(['label' => 'Gardien', 'phone' => '+221770000799', 'position' => 0]);
        Sanctum::actingAs($this->owner);

        $this->changer(['touched_contacts' => [['id' => $autre->id, 'label' => 'Pris']]])->assertOk()->assertJsonCount(0, 'data');
        $this->changer(['removed_contact_ids' => [$autre->id]])->assertOk();
        $this->assertSame('Gardien', $autre->fresh()?->label);
    }

    /**
     * @param  list<array<string, mixed>>  $contacts
     * @return list<int>
     */
    private function poser(array $contacts): array
    {
        return array_column($this->putJson("/api/properties/{$this->bien->id}/contacts", ['contacts' => $contacts])->assertOk()->json('data'), 'id');
    }

    /** @param array<string, mixed> $difference */
    private function changer(array $difference): TestResponse
    {
        return $this->putJson("/api/properties/{$this->bien->id}/contacts", $difference);
    }

    public function test_un_tiers_n_y_touche_pas(): void
    {
        Sanctum::actingAs(User::factory()->create());

        $this->getJson("/api/properties/{$this->bien->id}/contacts")->assertForbidden();
        $this->putJson("/api/properties/{$this->bien->id}/contacts", ['contacts' => $this->trois()])->assertForbidden();
        // L'autorisation passe AVANT la validation (TCK-305) : un corps invalide d'un tiers rend 403.
        $this->putJson("/api/properties/{$this->bien->id}/contacts", ['contacts' => 'x'])->assertForbidden();
        $this->assertSame(0, $this->bien->contacts()->count());
    }

    public function test_absents_de_toute_ressource_de_bien(): void
    {
        $this->bien->contacts()->create(['label' => 'Gardien', 'phone' => '+221771112233', 'has_whatsapp' => true, 'position' => 0]);

        $public = $this->getJson("/api/public/properties/{$this->bien->slug}")->assertOk();
        $this->assertStringNotContainsString('771112233', (string) $public->getContent());

        Sanctum::actingAs($this->owner);
        $prive = $this->getJson("/api/properties/{$this->bien->id}")->assertOk();
        $this->assertStringNotContainsString('771112233', (string) $prive->getContent());
    }

    public function test_supprimer_le_bien_supprime_ses_contacts(): void
    {
        $this->bien->contacts()->create(['phone' => '+221771112234', 'position' => 0]);

        $this->bien->forceDelete();

        $this->assertSame(0, DB::table('property_contacts')->count());
    }
}
