<?php

namespace Tests\Feature\Api;

use App\Exceptions\ApiError;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\InvoiceStatus;
use App\Models\Invoice;
use App\Models\User;
use App\Services\Invoice\GestesDeLaFacture;
use App\Services\Invoice\OverdueReminderService;
use App\Services\Model\InvoiceService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\Feature\Payments\QuiOuvreLePaiementEnLigneTest;
use Tests\TestCase;

/**
 * TCK-3011 (ADR-0139) — `abilities` d'une facture : chaque geste que l'API accepterait MAINTENANT pour
 * CE lecteur, policy et état compris ({@see GestesDeLaFacture}). Une clé par geste, vraie puis fausse.
 * La fiche (`InvoiceDetailDialog`) ne juge plus le statut : elle offrait « Payer en ligne » sur un
 * brouillon, que l'API refuse (409 `payment.not_payable`). La parité de `pay` et de la route qui ouvre le
 * paiement, lecteur par lecteur : {@see QuiOuvreLePaiementEnLigneTest}.
 */
class InvoiceGestesTest extends TestCase
{
    use CreatesAgencyMembers, RefreshDatabase;

    /** @return array<string, bool> */
    private function gestesDe(User $lecteur, Invoice $facture): array
    {
        Sanctum::actingAs($lecteur);

        return $this->getJson("/api/invoices/{$facture->id}")->assertOk()->json('data.abilities');
    }

    private function emetteur(): User
    {
        return User::factory()->create();
    }

    public function test_abilities_porte_une_cle_par_geste(): void
    {
        $emetteur = $this->emetteur();
        $facture = Invoice::factory()->create(['issued_by_id' => $emetteur->id]);

        $this->assertSame(GestesDeLaFacture::GESTES, array_keys($this->gestesDe($emetteur, $facture)));
    }

    public function test_un_brouillon_s_envoie_s_encaisse_s_annule_et_ne_se_paie_pas_en_ligne(): void
    {
        $emetteur = $this->emetteur();
        $gestes = $this->gestesDe($emetteur, Invoice::factory()->create(['issued_by_id' => $emetteur->id]));

        $this->assertTrue($gestes['send']);
        $this->assertTrue($gestes['mark_paid']);
        $this->assertTrue($gestes['cancel']);
        $this->assertFalse($gestes['pay']);
    }

    /** AC2 — une facture non brouillon ne propose pas l'envoi, et l'API le refuse. */
    public function test_ac2_une_facture_emise_ne_s_envoie_plus_et_l_api_le_refuse(): void
    {
        $emetteur = $this->emetteur();
        $facture = Invoice::factory()->sent()->create(['issued_by_id' => $emetteur->id]);
        $gestes = $this->gestesDe($emetteur, $facture);

        $this->assertFalse($gestes['send']);
        $this->assertTrue($gestes['mark_paid']);
        $this->assertTrue($gestes['cancel']);
        $this->assertFalse($gestes['pay'], 'payer en ligne est le geste du client facturé (TCK-3205)');

        $this->postJson("/api/invoices/{$facture->id}/send")->assertStatus(422)->assertJsonPath('code', 'invoice.not_draft_send');
    }

    public function test_une_facture_payee_n_offre_plus_aucun_geste(): void
    {
        $emetteur = $this->emetteur();
        $gestes = $this->gestesDe($emetteur, Invoice::factory()->paid()->create(['issued_by_id' => $emetteur->id]));

        // P349.05 — sauf la remettre à payer, si elle a été notée payée par erreur.
        $this->assertSame(['reopen' => true] + array_fill_keys(GestesDeLaFacture::GESTES, false), ['reopen' => $gestes['reopen']] + $gestes);
    }

    public function test_une_facture_annulee_n_offre_plus_aucun_geste(): void
    {
        $emetteur = $this->emetteur();
        $facture = Invoice::factory()->create(['issued_by_id' => $emetteur->id, 'status' => InvoiceStatus::Cancelled]);

        $this->assertSame(array_fill_keys(GestesDeLaFacture::GESTES, false), $this->gestesDe($emetteur, $facture));
    }

    public function test_le_client_lit_sa_facture_et_ne_peut_que_la_payer(): void
    {
        $client = User::factory()->create();
        $facture = Invoice::factory()->sent()->create([
            'issued_by_id' => $this->emetteur()->id,
            'customer_id' => Customer::factory()->create(['user_id' => $client->id])->id,
        ]);

        $this->assertSame(['send' => false, 'mark_paid' => false, 'cancel' => false, 'pay' => true, 'refund_duplicate' => false, 'credit' => false, 'reopen' => false], $this->gestesDe($client, $facture));
    }

    public function test_la_reponse_d_un_geste_porte_les_abilities_a_jour(): void
    {
        $emetteur = $this->emetteur();
        $facture = Invoice::factory()->create(['issued_by_id' => $emetteur->id]);
        Sanctum::actingAs($emetteur);

        $this->postJson("/api/invoices/{$facture->id}/send")->assertOk()
            ->assertJsonPath('data.abilities.send', false)
            ->assertJsonPath('data.abilities.mark_paid', true);
    }

    public function test_la_liste_ne_porte_pas_de_gestes(): void
    {
        $emetteur = $this->emetteur();
        Invoice::factory()->create(['issued_by_id' => $emetteur->id]);
        Sanctum::actingAs($emetteur);

        $this->assertArrayNotHasKey('abilities', $this->getJson('/api/invoices')->assertOk()->json('data.0'));
    }

    /**
     * La règle d'état se juge sur la ligne relue sous verrou, par le même prédicat : un brouillon chargé,
     * puis émis en base derrière lui, ne s'émet pas une seconde fois.
     */
    public function test_l_envoi_d_un_brouillon_perime_est_refuse_sous_verrou(): void
    {
        $facture = Invoice::factory()->create(['issued_by_id' => $this->emetteur()->id]);
        $perime = Invoice::query()->findOrFail($facture->id);
        Invoice::query()->whereKey($facture->id)->update(['status' => InvoiceStatus::Paid->value]);

        try {
            app(InvoiceService::class)->send($perime);
            $this->fail('Une facture payée ne s\'envoie pas.');
        } catch (ApiError $e) {
            $this->assertSame('invoice.not_draft_send', $e->errorCode);
        }
        $this->assertSame(InvoiceStatus::Paid, Invoice::query()->findOrFail($facture->id)->status);
    }

    /** Un brouillon du 1er décembre à échéance donnée, lu le 14 à 17 h par son émetteur. */
    private function brouillonDuPremierDecembre(?string $echeance): Invoice
    {
        $this->travelTo('2026-12-14 17:00:00');
        $emetteur = $this->emetteur();
        Sanctum::actingAs($emetteur);

        return Invoice::factory()->create([
            'issued_by_id' => $emetteur->id,
            'customer_id' => Customer::factory()->create(['user_id' => User::factory()->create()->id])->id,
            'issue_date' => '2026-12-01',
            'due_date' => $echeance,
        ]);
    }

    /** P299.08 (TCK-3625) — envoyée telle quelle, elle était relancée le lendemain matin. */
    public function test_un_brouillon_a_echeance_passee_ne_s_envoie_pas_et_personne_n_est_relance(): void
    {
        Notification::fake();
        $facture = $this->brouillonDuPremierDecembre('2026-12-10');

        $this->postJson("/api/invoices/{$facture->id}/send")
            ->assertStatus(422)->assertJsonPath('code', 'invoice.due_date_passed');

        $this->travelTo('2026-12-15 09:00:00');
        app(OverdueReminderService::class)->sendForAgency(null);
        Notification::assertNothingSent();
        $facture->refresh();
        $this->assertSame(InvoiceStatus::Draft, $facture->status);
    }

    public function test_une_nouvelle_echeance_permet_l_envoi(): void
    {
        Notification::fake();
        $facture = $this->brouillonDuPremierDecembre('2026-12-10');

        $this->postJson("/api/invoices/{$facture->id}/send", ['due_date' => '2026-12-31'])
            ->assertOk()->assertJsonPath('data.status', 'sent')->assertJsonPath('data.due_date', '2026-12-31');

        $this->travelTo('2026-12-15 09:00:00');
        app(OverdueReminderService::class)->sendForAgency(null);
        Notification::assertNothingSent();
        $this->assertSame(InvoiceStatus::Sent, $facture->refresh()->status);
    }

    public function test_une_echeance_du_jour_ou_absente_s_envoie_sans_nouvelle_date(): void
    {
        foreach (['2026-12-14', null] as $echeance) {
            $facture = $this->brouillonDuPremierDecembre($echeance);
            $this->postJson("/api/invoices/{$facture->id}/send")
                ->assertOk()->assertJsonPath('data.due_date', $echeance);
        }
    }

    public function test_la_nouvelle_echeance_ne_peut_pas_etre_passee_ni_preceder_l_emission(): void
    {
        $facture = $this->brouillonDuPremierDecembre('2026-12-10');
        $this->postJson("/api/invoices/{$facture->id}/send", ['due_date' => '2026-12-13'])->assertJsonValidationErrorFor('due_date');

        $facture->update(['issue_date' => '2026-12-20', 'due_date' => '2026-12-25']);
        $this->postJson("/api/invoices/{$facture->id}/send", ['due_date' => '2026-12-18'])->assertJsonValidationErrorFor('due_date');
        $this->assertSame(InvoiceStatus::Draft, $facture->refresh()->status);
    }

    /** Le refus d'accès précède la validation : un tiers ne lit pas les règles du champ. */
    public function test_un_tiers_recoit_403_meme_avec_une_date_mal_formee(): void
    {
        $facture = $this->brouillonDuPremierDecembre('2026-12-10');
        Sanctum::actingAs(User::factory()->create());

        $this->postJson("/api/invoices/{$facture->id}/send", ['due_date' => 'demain'])->assertForbidden();
    }

    /** P386.04 (TCK-4086) — la facture qui lui est adressée, un membre de l'agence la paie ; il ne la note pas payée, même émise par lui. */
    public function test_le_personnel_facture_ne_note_pas_sa_propre_facture_payee(): void
    {
        $agence = Agency::factory()->create();
        [$admin, $collegue] = [$this->agencyAdmin($agence), $this->agencyAdmin($agence)];
        $saFiche = Customer::factory()->create(['agency_id' => $agence->id, 'user_id' => $admin->id]);
        $facture = Invoice::factory()->sent()->create(['agency_id' => $agence->id, 'customer_id' => $saFiche->id, 'issued_by_id' => $admin->id]);

        $gestes = $this->gestesDe($admin, $facture);
        $this->assertSame([true, false, false], [$gestes['pay'], $gestes['mark_paid'], $gestes['cancel']]);
        $this->postJson("/api/invoices/{$facture->id}/mark-paid", ['payment_method' => 'cash'])->assertForbidden();
        $this->assertFalse($admin->can('update', $facture));

        $this->assertTrue($this->gestesDe($collegue, $facture)['mark_paid']);
    }
}
