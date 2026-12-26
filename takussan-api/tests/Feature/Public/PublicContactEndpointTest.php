<?php

namespace Tests\Feature\Public;

use App\Models\Agency;
use App\Models\Property;
use App\Models\User;
use App\Services\Auth\PhoneVerificationService;
use App\Services\Property\PrimaryPropertyContact;
use App\Services\Property\PropertyContactNumbers;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/** TCK-633 (lot C, AC8 / AC12) — `GET /public/properties/{slug}/contact` rend la LISTE des numéros. */
class PublicContactEndpointTest extends TestCase
{
    use RefreshDatabase;

    private function bienDe(User $owner): Property
    {
        return Property::factory()->deLHote($owner)->create();
    }

    public function test_principal_second_puis_sur_place(): void
    {
        $owner = User::factory()->hoteIndividuel()->create(['phone' => '+221770000801', 'phone_verified_at' => now(), 'phone_whatsapp' => true]);
        $owner->forceFill(['secondary_phone' => '+221770000802', 'secondary_phone_verified_at' => now(), 'secondary_phone_on_listings' => true])->save();
        $bien = $this->bienDe($owner);
        $bien->contacts()->create(['label' => 'Voisine', 'phone' => '+221770000804', 'has_whatsapp' => false, 'position' => 1]);
        $bien->contacts()->create(['label' => 'Gardien', 'phone' => '+221770000803', 'has_whatsapp' => true, 'position' => 0]);

        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()->assertExactJson(['data' => [
            ['phone' => '+221770000801', 'whatsapp' => true, 'label' => null, 'kind' => 'primary'],
            ['phone' => '+221770000802', 'whatsapp' => false, 'label' => null, 'kind' => 'secondary'],
            ['phone' => '+221770000803', 'whatsapp' => true, 'label' => 'Gardien', 'kind' => 'on_site'],
            ['phone' => '+221770000804', 'whatsapp' => false, 'label' => 'Voisine', 'kind' => 'on_site'],
        ]]);
    }

    /**
     * TCK-2389 — un numéro servi une seule fois : le contact sur place que « Publier pour lui » a créé porte le numéro de
     * l'annonceur ; une fois ce numéro vérifié, il est aussi le principal du bien, et ne sort pas deux fois.
     */
    public function test_un_numero_n_est_servi_qu_une_fois_sous_une_autre_ecriture(): void
    {
        $owner = User::factory()->hoteIndividuel()->create(['phone' => '+221771234567', 'phone_verified_at' => now(), 'phone_whatsapp' => false]);
        $bien = $this->bienDe($owner);
        $bien->contacts()->create(['label' => null, 'phone' => '77 123 45 67', 'has_whatsapp' => true, 'position' => 0]);
        $bien->contacts()->create(['label' => 'Gardien', 'phone' => '+221770000899', 'has_whatsapp' => false, 'position' => 1]);

        // La case WhatsApp du doublon rejoint l'entrée servie : la liste dit la même chose que le drapeau de la fiche.
        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()->assertExactJson(['data' => [
            ['phone' => '+221771234567', 'whatsapp' => true, 'label' => null, 'kind' => 'primary'],
            ['phone' => '+221770000899', 'whatsapp' => false, 'label' => 'Gardien', 'kind' => 'on_site'],
        ]]);
        $this->getJson("/api/public/properties/{$bien->slug}")->assertOk()->assertJsonPath('data.primary_contact.has_whatsapp', true);
    }

    public function test_un_second_numero_non_verifie_ne_sort_pas(): void
    {
        $owner = User::factory()->hoteIndividuel()->create(['phone' => '+221770000811', 'phone_verified_at' => now()]);
        $owner->forceFill(['secondary_phone' => '+221770000812', 'secondary_phone_verified_at' => null])->save();

        $this->getJson("/api/public/properties/{$this->bienDe($owner)->slug}/contact")
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.kind', 'primary');
    }

    /**
     * TCK-3326 (P278.05) — décision du porteur : vérifier un second numéro ne le publie pas. Il paraît sur les annonces
     * quand la personne l'a choisi (« Afficher sur mes annonces »), et en repart quand elle l'éteint.
     */
    public function test_un_second_numero_verifie_ne_sort_que_si_la_personne_l_affiche(): void
    {
        $owner = User::factory()->hoteIndividuel()->create(['phone' => '+221770000821', 'phone_verified_at' => null]);
        app(PhoneVerificationService::class)->markSecondaryVerified($owner, '+221770000822', true);
        $bien = $this->bienDe($owner);

        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/public/properties/{$bien->slug}")->assertOk()
            ->assertJsonPath('data.primary_contact.has_phone', false)
            ->assertJsonPath('data.primary_contact.has_whatsapp', false);

        Sanctum::actingAs($owner);
        $this->putJson('/api/auth/profile', ['secondary_phone_on_listings' => true])->assertOk()
            ->assertJsonPath('secondary_phone_on_listings', true);
        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()->assertExactJson(['data' => [
            ['phone' => '+221770000822', 'whatsapp' => true, 'label' => null, 'kind' => 'secondary'],
        ]]);

        $this->putJson('/api/auth/profile', ['secondary_phone_on_listings' => false])->assertOk();
        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()->assertJsonCount(0, 'data');
    }

    /** TCK-3326 — la migration allume le choix pour les seconds numéros déjà vérifiés, donc déjà affichés, et pour eux seuls. */
    public function test_la_migration_garde_affiche_un_second_numero_qui_l_etait(): void
    {
        $migration = require database_path('migrations/2026_12_23_332600_add_secondary_phone_on_listings_to_users_table.php');
        $migration->down();
        $affiche = User::factory()->hoteIndividuel()->create(['phone' => '+221770000831', 'phone_verified_at' => now()]);
        $affiche->forceFill(['secondary_phone' => '+221770000832', 'secondary_phone_verified_at' => now()])->save();
        $jamaisVerifie = User::factory()->hoteIndividuel()->create(['phone' => '+221770000833', 'phone_verified_at' => now()]);
        $jamaisVerifie->forceFill(['secondary_phone' => '+221770000834', 'secondary_phone_verified_at' => null])->save();
        $migration->up();

        $this->getJson("/api/public/properties/{$this->bienDe($affiche)->slug}/contact")->assertOk()
            ->assertJsonCount(2, 'data')->assertJsonPath('data.1.phone', '+221770000832');
        $this->assertFalse($jamaisVerifie->fresh()->secondary_phone_on_listings);
    }

    /**
     * Correction du lot C, tour 2 (décision de la session sur D10) — un numéro principal NON
     * vérifié n'est jamais servi au public : ni par `…/contact`, ni comme WhatsApp, ni comme
     * « Appeler » sur la fiche. Le bien reste en ligne ; ses contacts sur place restent servis.
     */
    public function test_un_principal_non_verifie_ne_sort_pas(): void
    {
        $owner = User::factory()->hoteIndividuel()->create(['phone' => '+221770000841', 'phone_verified_at' => null, 'phone_whatsapp' => true]);
        $bien = $this->bienDe($owner);

        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()->assertExactJson(['data' => []]);
        $fiche = $this->getJson("/api/public/properties/{$bien->slug}")->assertOk()
            ->assertJsonPath('data.primary_contact.has_phone', false)
            ->assertJsonPath('data.primary_contact.has_whatsapp', false);
        $this->assertStringNotContainsString('770000841', (string) $fiche->getContent());

        $bien->contacts()->create(['label' => 'Gardien', 'phone' => '+221770000842', 'has_whatsapp' => false, 'position' => 0]);
        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()->assertExactJson(['data' => [
            ['phone' => '+221770000842', 'whatsapp' => false, 'label' => 'Gardien', 'kind' => 'on_site'],
        ]]);
        // Un contact sur place suffit à proposer « Appeler ».
        $this->getJson("/api/public/properties/{$bien->slug}")->assertOk()
            ->assertJsonPath('data.primary_contact.has_phone', true);
    }

    /** Le contact change de numéro : le nouveau, non vérifié, ne sort pas tant qu'il ne l'est pas. */
    public function test_un_numero_change_ne_sort_qu_une_fois_verifie(): void
    {
        $owner = User::factory()->hoteIndividuel()->create(['phone' => '+221770000851', 'phone_verified_at' => now()]);
        $bien = $this->bienDe($owner);
        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()
            ->assertJsonPath('data.0.phone', '+221770000851');

        $owner->forceFill(['phone' => '+221770000852', 'phone_verified_at' => null])->save();
        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()->assertExactJson(['data' => []]);

        $owner->forceFill(['phone_verified_at' => now()])->save();
        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()->assertExactJson(['data' => [
            ['phone' => '+221770000852', 'whatsapp' => false, 'label' => null, 'kind' => 'primary'],
        ]]);
    }

    /**
     * Un bien d'agence EN LIGNE confié à un agent sans numéro vérifié : l'affectation reste
     * permise et le bien reste en ligne, mais le numéro de l'agent n'est pas servi.
     */
    public function test_un_agent_assigne_sans_numero_verifie_n_est_pas_servi(): void
    {
        $agency = Agency::factory()->create();
        $admin = User::factory()->create(['phone' => '+221770000861', 'phone_verified_at' => now()]);
        $this->materializeRoleProfile($admin, 'agency_admin', $agency);
        $agent = User::factory()->create(['phone' => '+221770000862', 'phone_verified_at' => null, 'phone_whatsapp' => true]);
        $this->materializeRoleProfile($agent, 'agent', $agency);
        $bien = Property::factory()->published()->create(['user_id' => $admin->id, 'agency_id' => $agency->id, 'visibility' => 'public']);
        $this->assertTrue(Property::query()->public()->whereKey($bien->id)->exists());

        Sanctum::actingAs($admin);
        $this->putJson("/api/properties/{$bien->id}/assigned-agent", ['user_id' => $agent->id])
            ->assertOk()->assertJsonPath('data.primary_contact.id', $agent->id);
        $this->assertTrue(Property::query()->public()->whereKey($bien->id)->exists());

        $contact = $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()->assertExactJson(['data' => []]);
        $this->assertStringNotContainsString('770000862', (string) $contact->getContent());
        $this->getJson("/api/public/properties/{$bien->slug}")->assertOk()
            ->assertJsonPath('data.primary_contact.has_whatsapp', false);

        $agent->forceFill(['phone_verified_at' => now()])->save();
        $this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()
            ->assertJsonPath('data.0.phone', '+221770000862')->assertJsonPath('data.0.whatsapp', true);
    }

    public function test_sans_numero_la_liste_est_vide(): void
    {
        $owner = User::factory()->hoteIndividuel()->create(['phone' => null]);

        $this->getJson("/api/public/properties/{$this->bienDe($owner)->slug}/contact")
            ->assertOk()->assertExactJson(['data' => []]);
    }

    /** WhatsApp : le bouton public s'affiche s'il existe au moins un numéro déclaré WhatsApp. */
    public function test_has_whatsapp(): void
    {
        $owner = User::factory()->hoteIndividuel()->create(['phone' => '+221770000821', 'phone_verified_at' => now()]);
        $bien = $this->bienDe($owner)->load(['contacts', ...PrimaryPropertyContact::eagerLoads()]);
        $this->assertFalse(PropertyContactNumbers::hasWhatsApp($bien, $owner));

        $bien->contacts()->create(['phone' => '+221770000822', 'has_whatsapp' => true, 'position' => 0]);
        $this->assertTrue(PropertyContactNumbers::hasWhatsApp($bien->load('contacts'), $owner));

        $owner->forceFill(['phone_whatsapp' => true])->save();
        $this->assertTrue(PropertyContactNumbers::hasWhatsApp($bien->setRelation('contacts', collect()), $owner->fresh()));

        // Un second numéro déclaré WhatsApp mais NON vérifié ne compte pas.
        $owner->forceFill(['phone_whatsapp' => false, 'secondary_phone' => '+221770000823', 'secondary_phone_whatsapp' => true])->save();
        $this->assertFalse(PropertyContactNumbers::hasWhatsApp($bien->setRelation('contacts', collect()), $owner->fresh()));
    }

    public function test_la_fiche_dit_has_whatsapp_sans_reveler_le_numero(): void
    {
        $owner = User::factory()->hoteIndividuel()->create(['phone' => '+221770000831', 'phone_verified_at' => now(), 'phone_whatsapp' => true]);
        $bien = $this->bienDe($owner);

        $fiche = $this->getJson("/api/public/properties/{$bien->slug}")->assertOk()
            ->assertJsonPath('data.primary_contact.has_whatsapp', true);
        $this->assertStringNotContainsString('770000831', (string) $fiche->getContent());

        $owner->forceFill(['phone_whatsapp' => false])->save();
        $this->getJson("/api/public/properties/{$bien->slug}")->assertOk()
            ->assertJsonPath('data.primary_contact.has_whatsapp', false);

        // Un contact SUR PLACE déclaré WhatsApp suffit — et son numéro ne sort pas non plus.
        $bien->contacts()->create(['label' => 'Gardien', 'phone' => '+221770000832', 'has_whatsapp' => true, 'position' => 0]);
        $fiche = $this->getJson("/api/public/properties/{$bien->slug}")->assertOk()
            ->assertJsonPath('data.primary_contact.has_whatsapp', true);
        $this->assertStringNotContainsString('770000832', (string) $fiche->getContent());
    }

    /** TCK-590 (ex-`PropertyContactTest`, versé par TCK-3017) — un brouillon n'a pas de numéro public : 404. */
    public function test_un_brouillon_rend_404(): void
    {
        $property = Property::factory()->draft()->create();

        $this->getJson("/api/public/properties/{$property->slug}/contact")->assertNotFound();
    }
}
