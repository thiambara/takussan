<?php

namespace Tests\Feature\Property;

use App\Models\Enums\FormerAccountPhone;
use App\Models\Property;
use App\Models\PropertyContact;
use App\Models\User;
use App\Services\Auth\PhoneVerificationService;
use App\Services\Property\FormerAccountPhoneContacts;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * TCK-3328 (P278.06) — ce que deviennent les contacts sur place qui portent un numéro que leur titulaire quitte
 * ({@see FormerAccountPhoneContacts}).
 *
 * Bien né du radar : l'ancien cesse d'être servi aussitôt, le nouveau prend sa place dès qu'il est vérifié. Contact saisi
 * à la main : rien ne s'écrit seul, le remplacement se propose.
 */
class AncienNumeroSurPlaceTest extends TestCase
{
    use RefreshDatabase;

    private const ANCIEN = '+221770000901';

    private const NOUVEAU = '+221770000902';

    private User $titulaire;

    protected function setUp(): void
    {
        parent::setUp();
        $this->titulaire = User::factory()->create(['phone' => self::ANCIEN, 'phone_verified_at' => now(), 'phone_whatsapp' => true]);
    }

    private function bien(bool $radar, string $telephone = '77 000 09 01', ?User $titulaire = null, ?string $libelle = null): Property
    {
        $bien = Property::factory()->published()->create([
            'user_id' => ($titulaire ?? $this->titulaire)->id,
            'agency_id' => null,
            'metadata' => $radar ? ['radar_listing_id' => 42] : null,
        ]);
        $bien->contacts()->create(['label' => $libelle, 'phone' => $telephone, 'has_whatsapp' => true, 'position' => 0]);

        return $bien;
    }

    /** @return list<string> */
    private function servis(Property $bien): array
    {
        return array_column($this->getJson("/api/public/properties/{$bien->slug}/contact")->assertOk()->json('data'), 'phone');
    }

    private function quitterLeNumero(?string $nouveau = self::NOUVEAU): void
    {
        $this->titulaire->forceFill(['phone' => $nouveau, 'phone_verified_at' => null])->save();
    }

    private function verifierLeNouveau(string $numero = self::NOUVEAU): void
    {
        app(PhoneVerificationService::class)->markVerified($this->titulaire, $numero);
    }

    public function test_un_bien_du_radar_ne_sert_plus_l_ancien_numero_et_sert_le_nouveau_une_fois_verifie(): void
    {
        $bien = $this->bien(radar: true);
        $this->assertSame([self::ANCIEN], $this->servis($bien));

        $this->quitterLeNumero();
        $this->assertSame([], $this->servis($bien));
        $this->getJson("/api/public/properties/{$bien->slug}")->assertOk()
            ->assertJsonPath('data.primary_contact.has_phone', false)
            ->assertJsonPath('data.primary_contact.has_whatsapp', false);

        $this->verifierLeNouveau();
        $this->assertSame([self::NOUVEAU], $this->servis($bien));
        $contact = $bien->contacts()->sole();
        $this->assertSame(self::NOUVEAU, $contact->phone);
        // La réponse WhatsApp suit le numéro : le nouveau n'en a encore reçu aucune.
        $this->assertFalse($contact->has_whatsapp);
        $this->assertNull($contact->former_account_phone);
    }

    /** Deux changements d'affilée : le contact suspendu attend le premier numéro vérifié, quel qu'il soit. */
    public function test_un_second_changement_avant_verification_garde_le_contact_suspendu(): void
    {
        $bien = $this->bien(radar: true);
        $this->quitterLeNumero();
        $this->quitterLeNumero('+221770000903');
        $this->assertSame([], $this->servis($bien));

        $this->verifierLeNouveau('+221770000903');
        $this->assertSame('+221770000903', $bien->contacts()->sole()->phone);
    }

    public function test_revenir_a_l_ancien_numero_leve_la_marque(): void
    {
        $radar = $this->bien(radar: true);
        $saisi = $this->bien(radar: false);
        $this->quitterLeNumero();
        $this->quitterLeNumero(self::ANCIEN);

        $this->assertSame(['77 000 09 01'], $this->servis($radar));
        $this->assertNull($saisi->contacts()->sole()->former_account_phone);
    }

    public function test_retirer_son_numero_suspend_aussi_l_ancien(): void
    {
        $bien = $this->bien(radar: true);
        $this->quitterLeNumero(null);

        $this->assertSame([], $this->servis($bien));
    }

    public function test_un_contact_saisi_a_la_main_reste_intact_et_le_remplacement_se_propose(): void
    {
        $bien = $this->bien(radar: false, libelle: 'Bureau');
        $this->quitterLeNumero();
        $this->verifierLeNouveau();

        $contact = $bien->contacts()->sole();
        $this->assertSame('77 000 09 01', $contact->phone);
        $this->assertTrue($contact->has_whatsapp);
        $this->assertSame([self::NOUVEAU, '77 000 09 01'], $this->servis($bien));

        Sanctum::actingAs($this->titulaire->fresh());
        $this->getJson('/api/me/former-phone-contacts')->assertOk()->assertExactJson(['data' => [[
            'id' => $contact->id,
            'label' => 'Bureau',
            'phone' => '77 000 09 01',
            'property' => ['id' => $bien->id, 'title' => $bien->title],
        ]]]);

        $this->postJson('/api/me/former-phone-contacts/replace')->assertOk()->assertExactJson(['data' => []]);
        $this->assertSame(self::NOUVEAU, $contact->fresh()->phone);
        $this->assertSame('Bureau', $contact->fresh()->label);
        $this->assertSame([self::NOUVEAU], $this->servis($bien));
    }

    public function test_garder_l_ancien_numero_retire_la_proposition_sans_rien_changer(): void
    {
        $bien = $this->bien(radar: false);
        $this->quitterLeNumero();
        Sanctum::actingAs($this->titulaire->fresh());

        $this->deleteJson('/api/me/former-phone-contacts')->assertOk()->assertExactJson(['data' => []]);
        $this->getJson('/api/me/former-phone-contacts')->assertOk()->assertJsonCount(0, 'data');
        $this->assertSame('77 000 09 01', $bien->contacts()->sole()->phone);
    }

    /** Un numéro non vérifié n'en remplace aucun : il serait servi aux visiteurs sans preuve. */
    public function test_le_remplacement_attend_la_verification(): void
    {
        $bien = $this->bien(radar: false);
        $this->quitterLeNumero();
        Sanctum::actingAs($this->titulaire->fresh());

        $this->postJson('/api/me/former-phone-contacts/replace')->assertUnprocessable()
            ->assertJsonPath('code', 'property_contact.phone_unverified');
        $this->assertSame('77 000 09 01', $bien->contacts()->sole()->phone);
        $this->getJson('/api/me/former-phone-contacts')->assertJsonCount(1, 'data');
    }

    /** Porter puis quitter le numéro d'autrui ne touche pas à ses annonces ; et sa proposition n'est pas la mienne. */
    public function test_seuls_les_biens_du_titulaire_sont_concernes(): void
    {
        $autre = User::factory()->create(['phone' => self::ANCIEN, 'phone_verified_at' => null]);
        $duRadar = $this->bien(radar: true, titulaire: $autre);
        $saisi = $this->bien(radar: false, titulaire: $autre);
        $gardien = $this->bien(radar: true, telephone: '+221770000999');

        $this->quitterLeNumero();

        $this->assertSame(['77 000 09 01'], $this->servis($duRadar));
        $this->assertNull($saisi->contacts()->sole()->former_account_phone);
        $this->assertSame(['+221770000999'], $this->servis($gardien));
        Sanctum::actingAs($this->titulaire->fresh());
        $this->getJson('/api/me/former-phone-contacts')->assertOk()->assertJsonCount(0, 'data');
    }

    /** L'éditeur du bien remplace toute la liste : la marque d'un numéro qui n'a pas bougé le suit. */
    public function test_enregistrer_la_liste_ne_remet_pas_l_ancien_numero_en_service(): void
    {
        $bien = $this->bien(radar: true);
        $this->quitterLeNumero();
        Sanctum::actingAs($this->titulaire->fresh());

        $this->putJson("/api/properties/{$bien->id}/contacts", ['contacts' => [
            ['label' => null, 'phone' => self::ANCIEN, 'has_whatsapp' => true],
            ['label' => 'Gardien', 'phone' => '+221770000998'],
        ]])->assertOk()->assertJsonCount(2, 'data');

        $this->assertSame(['+221770000998'], $this->servis($bien));
        $this->assertSame(FormerAccountPhone::Suspended, PropertyContact::query()->where('position', 0)->sole()->former_account_phone);
    }

    /** P330.03 — l'écran ouvert avant le changement de numéro n'envoie que ce qu'on y a touché : l'ancien reste tu. */
    public function test_un_ecran_ouvert_avant_le_changement_ne_remet_pas_l_ancien_numero_en_ligne(): void
    {
        $bien = $this->bien(radar: true, libelle: 'Bureau');
        Sanctum::actingAs($this->titulaire);
        $url = "/api/properties/{$bien->id}/contacts";
        $id = $this->getJson($url)->assertOk()->json('data.0.id');

        $this->quitterLeNumero();
        Sanctum::actingAs($this->titulaire->fresh());
        $this->putJson($url, ['touched_contacts' => [['id' => $id, 'label' => 'Accueil'], ['phone' => '+221770000998']]])->assertOk();
        $this->assertSame(['+221770000998'], $this->servis($bien), 'suspendu, et retouché : toujours tu');

        $this->verifierLeNouveau();
        $this->putJson($url, ['touched_contacts' => [['id' => $id, 'label' => 'Agence']]])->assertOk()
            ->assertJsonPath('data.0.label', 'Agence')->assertJsonPath('data.0.phone', self::NOUVEAU);
        $this->assertSame([self::NOUVEAU, '+221770000998'], $this->servis($bien));
    }

    /** La marque suit le numéro, retiré puis ressaisi dans le même envoi ; un autre numéro la lève. */
    public function test_la_marque_suit_le_numero_dans_une_difference(): void
    {
        $bien = $this->bien(radar: true);
        $this->quitterLeNumero();
        Sanctum::actingAs($this->titulaire->fresh());
        $url = "/api/properties/{$bien->id}/contacts";
        $id = $bien->contacts()->sole()->id;

        $id = $this->putJson($url, ['removed_contact_ids' => [$id], 'touched_contacts' => [['phone' => self::ANCIEN]]])->assertOk()->json('data.0.id');
        $this->assertSame([], $this->servis($bien));

        $this->putJson($url, ['touched_contacts' => [['id' => $id, 'phone' => '+221770000998']]])->assertOk();
        $this->assertSame(['+221770000998'], $this->servis($bien));
    }

    /** L'avertissement de « Mes biens » : combien d'annonces en ligne servent quand même mon numéro non vérifié. */
    public function test_le_resume_compte_les_annonces_ou_mon_numero_non_verifie_est_servi_sur_place(): void
    {
        $this->bien(radar: false);
        $this->bien(radar: false, telephone: '+221770000999');
        $lire = function (): int {
            Sanctum::actingAs($this->titulaire->fresh());

            return $this->getJson('/api/properties/portfolio-summary')->assertOk()->json('data.unverified_phone_on_site');
        };
        $this->assertSame(0, $lire(), 'un numéro vérifié : rien à nuancer');

        $this->titulaire->forceFill(['phone_verified_at' => null])->save();
        $this->assertSame(1, $lire());

        $this->quitterLeNumero();
        $this->assertSame(0, $lire(), 'le nouveau numéro, lui, n\'est servi nulle part');
    }
}
