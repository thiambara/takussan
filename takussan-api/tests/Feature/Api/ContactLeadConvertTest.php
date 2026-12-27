<?php

namespace Tests\Feature\Api;

use App\Domain\Notifications\NotificationCode;
use App\Models\Customer;
use App\Models\Enums\ContactLeadChannel;
use App\Models\Profiles\OwnerProfile;
use App\Models\PropertyContactLead;
use App\Notifications\CodedNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\ApiTestCase;
use Tests\Support\FabriqueDemandesEtVisites;

/**
 * TCK-590 AC16 — une demande devient une fiche client de l'agence de la demande, à l'étape `lead`,
 * nom découpé, `customer_id` posé et demande traitée ; une seconde conversion est refusée.
 */
class ContactLeadConvertTest extends ApiTestCase
{
    use FabriqueDemandesEtVisites;
    use RefreshDatabase;

    public function test_convertir_cree_la_fiche_dans_l_agence_de_la_demande(): void
    {
        $x = $this->agence();
        $agent = $this->personnel($x);
        $lead = PropertyContactLead::factory()->create([
            'property_id' => $this->bienDe($x)->id, 'agency_id' => $x->id, 'recipient_user_id' => $agent->id,
            'name' => 'Awa Diop Ndiaye', 'email' => 'awa@example.com', 'phone' => '+221771234567',
        ]);

        Sanctum::actingAs($agent);

        $response = $this->postJson("/api/contact-leads/{$lead->id}/convert")->assertCreated();

        $customer = Customer::query()->findOrFail($response->json('customer.id'));
        $this->assertSame($x->id, $customer->agency_id);
        $this->assertSame('lead', $customer->pipeline_stage->value);
        $this->assertSame('Awa', $customer->first_name);
        $this->assertSame('Diop Ndiaye', $customer->last_name);
        $this->assertSame('+221771234567', $customer->phone);
        $this->assertSame('awa@example.com', $customer->email);

        $lead->refresh();
        $this->assertSame($customer->id, $lead->customer_id);
        $this->assertNotNull($lead->handled_at);
        $this->assertSame($agent->id, $lead->handled_by_id);

        $this->postJson("/api/contact-leads/{$lead->id}/convert")
            ->assertStatus(409)
            ->assertJsonPath('code', 'lead.already_converted')
            // P182.03 (TCK-1824) — le 409 porte la fiche, sous la forme du 201 : un écran dont la
            // première réponse s'est perdue la montre au lieu d'une erreur.
            ->assertJsonPath('customer.id', $customer->id);
        $this->assertSame(1, Customer::query()->where('agency_id', $x->id)->count());
    }

    /**
     * Vérification adverse (m2) — une demande SANS agence ne devient pas une fiche de l'agence
     * active de l'acteur : 422 codé, aucune fiche.
     */
    public function test_m2_une_demande_sans_agence_ne_se_convertit_pas(): void
    {
        $z = $this->agence();
        $bailleur = $this->bailleur($z);
        $lead = PropertyContactLead::factory()->create([
            'property_id' => $this->bienDe($z, $bailleur)->id, 'agency_id' => null, 'recipient_user_id' => $bailleur->id,
        ]);

        Sanctum::actingAs($bailleur);
        $this->postJson("/api/contact-leads/{$lead->id}/convert")
            ->assertUnprocessable()
            ->assertJsonPath('code', 'lead.without_agency');
        $this->assertDatabaseCount('customers', 0);
        $this->assertNull($lead->fresh()->customer_id);
    }

    public function test_un_clic_ne_se_convertit_pas_et_un_tiers_est_refuse(): void
    {
        $x = $this->agence();
        $agent = $this->personnel($x);
        $clic = PropertyContactLead::factory()->click(ContactLeadChannel::Call)->create([
            'property_id' => $this->bienDe($x)->id, 'agency_id' => $x->id, 'recipient_user_id' => $agent->id,
        ]);

        Sanctum::actingAs($this->personnel($this->agence()));
        $this->postJson("/api/contact-leads/{$clic->id}/convert")->assertForbidden();

        Sanctum::actingAs($agent);
        $this->postJson("/api/contact-leads/{$clic->id}/convert")->assertUnprocessable();
        $this->assertDatabaseCount('customers', 0);
    }

    /**
     * TCK-1343 (P125.02) — une fiche de l'agence au même téléphone : la conversion rend 409
     * `customer.duplicate` avec `existing`, comme la création à la main, et ne crée rien ;
     * `allow_duplicate` la force.
     */
    public function test_un_doublon_au_meme_telephone_rend_409_sauf_allow_duplicate(): void
    {
        $x = $this->agence();
        $agent = $this->personnel($x);
        $existante = Customer::factory()->create([
            'agency_id' => $x->id, 'added_by_id' => $agent->id, 'phone' => '77 123 45 67', 'email' => null,
        ]);
        $this->assertSame('+221771234567', $existante->fresh()->phone);
        $lead = PropertyContactLead::factory()->create([
            'property_id' => $this->bienDe($x)->id, 'agency_id' => $x->id, 'recipient_user_id' => $agent->id,
            'name' => 'Awa Diop', 'email' => 'awa@example.com', 'phone' => '+221771234567',
        ]);

        Sanctum::actingAs($agent);

        $this->postJson("/api/contact-leads/{$lead->id}/convert")
            ->assertStatus(409)
            ->assertJsonPath('code', 'customer.duplicate')
            ->assertJsonPath('existing.0.id', $existante->id)
            ->assertJsonPath('existing.0.matched_on', 'phone');
        $this->assertSame(1, Customer::query()->where('agency_id', $x->id)->count());
        $this->assertNull($lead->fresh()->customer_id);
        $this->assertNull($lead->fresh()->handled_at);

        $response = $this->postJson("/api/contact-leads/{$lead->id}/convert", ['allow_duplicate' => true])
            ->assertCreated();
        $this->assertNotSame($existante->id, $response->json('customer.id'));
        $this->assertSame(2, Customer::query()->where('agency_id', $x->id)->count());
    }

    /** TCK-1343 — même règle sur l'e-mail replié, comme `CustomerDuplicateDetector`. */
    public function test_un_doublon_au_meme_email_rend_409(): void
    {
        $x = $this->agence();
        $agent = $this->personnel($x);
        Customer::factory()->create([
            'agency_id' => $x->id, 'added_by_id' => $agent->id, 'phone' => null, 'email' => 'Awa@Example.com',
        ]);
        $lead = PropertyContactLead::factory()->create([
            'property_id' => $this->bienDe($x)->id, 'agency_id' => $x->id, 'recipient_user_id' => $agent->id,
            'name' => 'Awa Diop', 'email' => 'awa@example.com', 'phone' => null,
        ]);

        Sanctum::actingAs($agent);
        $this->postJson("/api/contact-leads/{$lead->id}/convert")
            ->assertStatus(409)
            ->assertJsonPath('existing.0.matched_on', 'email');
        $this->assertSame(1, Customer::query()->where('agency_id', $x->id)->count());
    }

    /** TCK-1343 — `allow_duplicate` se valide comme à la création : un booléen. */
    public function test_allow_duplicate_doit_etre_un_booleen(): void
    {
        $x = $this->agence();
        $agent = $this->personnel($x);
        $lead = PropertyContactLead::factory()->create([
            'property_id' => $this->bienDe($x)->id, 'agency_id' => $x->id, 'recipient_user_id' => $agent->id,
        ]);

        Sanctum::actingAs($agent);
        $this->postJson("/api/contact-leads/{$lead->id}/convert", ['allow_duplicate' => 'oui'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('allow_duplicate');
    }

    /** P370.02 (TCK-4070) — la fiche née d'une demande a pour référent le destinataire de la demande, pas le collègue qui a cliqué. */
    public function test_la_fiche_convertie_a_pour_referent_le_destinataire_de_la_demande(): void
    {
        $x = $this->agence();
        [$agent, $admin] = [$this->personnel($x), $this->personnel($x, 'agency_admin')];
        $creer = fn (?int $destinataire) => PropertyContactLead::factory()->create([
            'property_id' => $this->bienDe($x)->id, 'agency_id' => $x->id, 'recipient_user_id' => $destinataire,
        ])->id;
        Sanctum::actingAs($admin);

        $deLAgent = $this->postJson('/api/contact-leads/'.$creer($agent->id).'/convert')->assertCreated()->json('customer.id');
        $dePersonne = $this->postJson('/api/contact-leads/'.$creer(null).'/convert')->assertCreated()->json('customer.id');

        $this->assertSame($agent->id, Customer::query()->findOrFail($deLAgent)->relationships()->where('is_primary', true)->sole()->user_id);
        $this->assertSame($admin->id, Customer::query()->findOrFail($dePersonne)->relationships()->where('is_primary', true)->sole()->user_id);
    }

    /**
     * P385.01 (TCK-4085) — la fiche que le bailleur fait naître est suivie par quelqu'un de l'agence : le référent de son
     * mandat, sinon l'agent principal du bien, sinon personne (« sans référent »).
     */
    public function test_la_fiche_convertie_par_le_bailleur_est_suivie_par_l_agence(): void
    {
        $x = $this->agence();
        $bailleur = $this->bailleur($x);
        $bien = $this->bienDe($x, $bailleur);
        $referents = function () use ($x, $bailleur, $bien): array {
            $lead = PropertyContactLead::factory()->create(['property_id' => $bien->id, 'agency_id' => $x->id, 'recipient_user_id' => $bailleur->id]);
            Sanctum::actingAs($bailleur);
            $fiche = $this->postJson("/api/contact-leads/{$lead->id}/convert")->assertCreated()->json('customer.id');

            return Customer::query()->findOrFail($fiche)->relationships()->where('is_primary', true)->pluck('user_id')->all();
        };

        $this->assertSame([], $referents());

        $agent = $this->personnel($x);
        $this->collaborateur($bien, $agent);
        $this->assertSame([$agent->id], $referents());

        $duMandat = $this->personnel($x);
        OwnerProfile::query()->where('user_id', $bailleur->id)->update(['referent_agent_id' => $duMandat->id]);
        $this->assertSame([$duMandat->id], $referents());
    }

    /** P385.02 (TCK-4085) — le double que le bailleur crée sans le savoir : l'agence en est prévenue, lui n'apprend rien. */
    public function test_le_doublon_cree_par_le_bailleur_se_dit_a_l_agence_seule(): void
    {
        Notification::fake();
        $x = $this->agence();
        $admin = $this->personnel($x, 'agency_admin');
        $bailleur = $this->bailleur($x);
        $this->ficheClient($x, null, ['phone' => '+221771234567']);
        $convertir = function (string $telephone) use ($x, $bailleur): array {
            $lead = PropertyContactLead::factory()->create([
                'property_id' => $this->bienDe($x, $bailleur)->id, 'agency_id' => $x->id, 'recipient_user_id' => $bailleur->id,
                'name' => 'Awa Diop', 'phone' => $telephone, 'email' => null,
            ]);
            Sanctum::actingAs($bailleur);

            return $this->postJson("/api/contact-leads/{$lead->id}/convert")->assertCreated()->json();
        };
        $duDouble = fn (CodedNotification $n): bool => $n->code === NotificationCode::LeadConvertedTwice;

        $neuve = $convertir('+221770000001');
        Notification::assertNotSentTo($admin, CodedNotification::class, $duDouble);

        $double = $convertir('+221771234567');
        Notification::assertSentTo($admin, CodedNotification::class, $duDouble);
        Notification::assertNotSentTo($bailleur, CodedNotification::class, $duDouble);
        $this->assertSame(array_keys($neuve['customer']), array_keys($double['customer']));
        $this->assertArrayNotHasKey('existing', $double);
    }
}
