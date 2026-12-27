<?php

namespace Tests\Feature\Payout;

use App\Models\Agency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\Payout;
use App\Models\Profiles\OwnerProfile;
use App\Models\ServiceProviderBill;
use App\Models\User;
use App\Services\Payout\OwnerStatementSnapshots;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P268.01 (ADR-0039, amendement du 2026-12-23) — un loyer encaissé dans une autre devise que celle de
 * l'agence ne rend plus illisibles le relevé, le carnet des bailleurs, la fiche, la préparation ni le
 * départ : la devise de l'agence garde ses clés, chaque autre suit dans `other_currencies`. Le refus
 * `payout.mixed_currencies` ne reste qu'à la création d'un reversement.
 */
class RelevesEnPlusieursDevisesTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $admin;

    private User $enFrancs;

    private User $mixte;

    private Lease $bailEnEuros;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow('2026-09-20 10:00:00');
        $this->agency = $this->moneyAgency();
        [$this->enFrancs, $this->mixte] = [$this->landlordOf($this->agency), $this->landlordOf($this->agency)];
        $this->leasePayment($this->leaseOf($this->agency, $this->enFrancs), 100_000);
        $this->leasePayment($this->leaseOf($this->agency, $this->mixte), 200_000);
        $this->bailEnEuros = $this->leaseOf($this->agency, $this->mixte);
        $this->admin = $this->agencyAdmin($this->agency);
        $this->actingAsApi($this->admin);
    }

    private function loyerEnEuros(float $montant = 1_000, ?string $paidAt = '2026-09-10 10:00:00'): int
    {
        $loyer = $this->leasePayment($this->bailEnEuros, $montant, LeasePaymentType::Rent, $paidAt, $paidAt === null ? PaymentStatus::Pending : PaymentStatus::Paid);
        $loyer->forceFill(['currency' => 'EUR'])->save();

        return (int) $loyer->id;
    }

    private function profil(User $landlord): OwnerProfile
    {
        return OwnerProfile::query()->where('user_id', $landlord->id)->where('agency_id', $this->agency->id)->sole();
    }

    private function releve(User $landlord, string $period = '2026-09'): string
    {
        return "/api/owner-statements?period={$period}&landlord_id={$landlord->id}&agency_id={$this->agency->id}";
    }

    public function test_le_releve_rend_un_total_par_devise_et_les_francs_ne_bougent_pas(): void
    {
        $avant = $this->getJson($this->releve($this->mixte))->assertOk()->json('data');
        $this->assertArrayNotHasKey('other_currencies', $avant, 'une seule devise : la réponse garde sa forme');

        $this->loyerEnEuros();
        $this->loyerEnEuros(300, null);
        ServiceProviderBill::factory()->validated()->create([
            'agency_id' => $this->agency->id, 'property_id' => $this->bailEnEuros->property_id, 'amount' => 50, 'currency' => 'EUR',
        ]);
        $apres = $this->getJson($this->releve($this->mixte))->assertOk()->json('data');

        $this->assertSame('XOF', $apres['currency']);
        $this->assertEquals($avant['totals'], $apres['totals']);
        $this->assertEquals([[
            'currency' => 'EUR', 'gross' => 1_000, 'commission' => 100, 'fees' => 0, 'net' => 900,
            'clawback' => 0, 'credit' => 0, 'paid_out' => 0, 'remaining_to_pay' => 900,
        ]], $apres['other_currencies']);
        $this->assertEquals(180_000, $apres['balance']['remaining_to_pay']);
        $this->assertEquals([['currency' => 'EUR', 'remaining_to_pay' => 900]], $apres['balance']['other_currencies']);

        $this->assertSame([null, 'EUR'], array_map(fn (array $l) => $l['currency'] ?? null, $apres['lines']['lease_payments']));
        $bien = collect($apres['properties'])->firstWhere('property_id', $this->bailEnEuros->property_id);
        $this->assertEquals([0, 0], [$bien['collected'], $bien['expected_rent']]);
        $this->assertEquals([[
            'currency' => 'EUR', 'collected' => 1_000, 'commission' => 100, 'fees' => 0, 'net' => 900, 'expected_rent' => 1_300,
        ]], $bien['other_currencies']);
        $this->assertEquals([1, 0, [['currency' => 'EUR', 'amount' => 300]]], [
            $apres['unpaid']['count'], $apres['unpaid']['amount'], $apres['unpaid']['other_currencies'],
        ]);

        // Le bailleur lit le même relevé ; les deux exports se rendent, l'euro dit en euros.
        $csv = $this->get(str_replace('?', '/csv?', $this->releve($this->mixte)))->assertOk()->streamedContent();
        $this->assertStringContainsString('totals:EUR;;;;900;100', $csv);
        $this->get(str_replace('?', '/pdf?', $this->releve($this->mixte)))->assertOk();
        $this->actingAsApi($this->mixte);
        $this->getJson('/api/owner-statements?period=2026-09')->assertOk()->assertJsonPath('data.other_currencies.0.currency', 'EUR');
    }

    public function test_le_pdf_imprime_chaque_montant_dans_sa_devise(): void
    {
        $this->loyerEnEuros();
        $statement = app(OwnerStatementSnapshots::class)->served($this->agency, $this->mixte, '2026-09');

        $texte = preg_replace('/[\s\x{00A0}\x{202F}]+/u', ' ', html_entity_decode(strip_tags(view('pdf.statements.owner', [
            'title' => 't', 'document_label' => 't', 'agency' => $this->agency, 'statement' => $statement,
        ])->render())));

        $this->assertStringContainsString('200 000 F CFA + 1 000,00 €', $texte);
        $this->assertStringContainsString('180 000 F CFA + 900,00 €', $texte);
    }

    public function test_un_releve_envoye_dit_en_rectificatif_l_ecart_de_chaque_devise(): void
    {
        $snapshots = app(OwnerStatementSnapshots::class);
        $snapshots->record($this->agency, $this->mixte, '2026-09', now());
        $this->assertNull($this->getJson($this->releve($this->mixte))->json('data.rectification'));

        $this->loyerEnEuros();
        $data = $this->getJson($this->releve($this->mixte))->assertOk()->json('data');

        $this->assertArrayNotHasKey('other_currencies', $data, 'le mois envoyé reste celui qui a été envoyé');
        $this->assertSame([], $data['rectification']['delta']);
        $this->assertEquals([['currency' => 'EUR', 'gross' => 1_000, 'commission' => 100, 'net' => 900, 'remaining_to_pay' => 900]], $data['rectification']['delta_other_currencies']);
        $this->assertCount(1, $data['rectification']['lines']['added']['lease_payments']);
    }

    public function test_le_carnet_et_la_fiche_restent_lisibles_pour_toute_l_agence(): void
    {
        $avant = $this->getJson('/api/owners')->assertOk()->json('meta.summary');
        $this->loyerEnEuros();

        $reponse = $this->getJson('/api/owners?sort=-remaining_to_pay')->assertOk();
        $lignes = collect($reponse->json('data'))->keyBy('user_id');
        $this->assertEquals([90_000, 180_000], [$lignes[$this->enFrancs->id]['remaining_to_pay'], $lignes[$this->mixte->id]['remaining_to_pay']]);
        $this->assertArrayNotHasKey('other_currencies', $lignes[$this->enFrancs->id]);
        $this->assertEquals([['currency' => 'EUR', 'remaining_to_pay' => 900, 'collected_this_month' => 1_000]], $lignes[$this->mixte->id]['other_currencies']);
        $this->assertEquals($avant['remaining_to_pay'], $reponse->json('meta.summary.remaining_to_pay'));
        $this->assertEquals([['currency' => 'EUR', 'remaining_to_pay' => 900]], $reponse->json('meta.summary.other_currencies'));
        $this->assertSame(2, $reponse->json('meta.summary.with_remaining'));
        $this->assertSame(['XOF', 'XOF'], [$lignes[$this->mixte->id]['currency'], $reponse->json('meta.summary.currency')]);

        $fiche = $this->getJson("/api/owners/{$this->profil($this->mixte)->id}?period=2026-09")->assertOk()->json('data');
        $this->assertEquals([200_000, 180_000], [$fiche['figures']['collected'], $fiche['balance']['remaining_to_pay']]);
        $this->assertEquals([[
            'currency' => 'EUR', 'collected' => 1_000, 'commission' => 100, 'fees' => 0, 'net' => 900, 'paid_out' => 0, 'remaining_to_pay' => 900,
        ]], $fiche['figures']['other_currencies']);
        $this->assertEquals([['currency' => 'EUR', 'remaining_to_pay' => 900]], $fiche['balance']['other_currencies']);
    }

    /** P328.03 (TCK-3798) — le carnet d'une agence en euros dit la devise de ses montants, ligne et résumé. */
    public function test_le_carnet_d_une_agence_en_euros_dit_ses_montants_en_euros(): void
    {
        $this->agency->forceFill(['currency' => 'EUR'])->save();
        $this->loyerEnEuros();

        $reponse = $this->getJson('/api/owners')->assertOk();
        $ligne = collect($reponse->json('data'))->firstWhere('user_id', $this->mixte->id);

        $this->assertEquals(['EUR', 900, 1_000], [$ligne['currency'], $ligne['remaining_to_pay'], $ligne['collected_this_month']]);
        $this->assertEquals([['currency' => 'XOF', 'remaining_to_pay' => 180_000, 'collected_this_month' => 200_000]], $ligne['other_currencies']);
        $this->assertEquals(['EUR', 900], [$reponse->json('meta.summary.currency'), $reponse->json('meta.summary.remaining_to_pay')]);
        $this->assertEquals([['currency' => 'XOF', 'remaining_to_pay' => 270_000]], $reponse->json('meta.summary.other_currencies'));
    }

    /** Un bailleur soldé en francs à qui il reste des euros compte parmi ceux à qui verser. */
    public function test_un_reste_dans_la_seule_autre_devise_est_un_reste_a_verser(): void
    {
        Payout::factory()->create([
            'agency_id' => $this->agency->id, 'landlord_id' => $this->mixte->id, 'status' => 'completed', 'payee_role' => 'landlord',
            'gross_amount' => 200_000, 'commission_amount' => 20_000, 'fees_amount' => 0, 'net_amount' => 180_000, 'currency' => 'XOF',
            'processed_at' => '2026-09-15 10:00:00',
        ]);
        $this->assertEquals([$this->enFrancs->id], $this->getJson('/api/owners?filter[has_remaining]=1')->assertOk()->json('data.*.user_id'));

        $this->loyerEnEuros();

        $this->assertEqualsCanonicalizing([$this->enFrancs->id, $this->mixte->id], $this->getJson('/api/owners?filter[has_remaining]=1')->assertOk()->json('data.*.user_id'));
        $depart = $this->getJson("/api/owners/{$this->profil($this->mixte)->id}/departure")->assertOk()->json('data');
        $this->assertSame(1, $depart['blocking']['positive_balance'], 'un départ n’est soldé que si chaque devise l’est');
        $this->assertEquals([0, [['currency' => 'EUR', 'remaining_to_pay' => 900]]], [$depart['balance']['remaining_to_pay'], $depart['balance']['other_currencies']]);
        $this->assertFalse($depart['can_depart']);
        $this->assertSame(OwnerProfileStatus::Active, $this->profil($this->mixte)->status);
    }

    public function test_la_preparation_separe_les_devises_et_seule_la_creation_les_refuse(): void
    {
        $euros = $this->loyerEnEuros();

        $data = $this->getJson("/api/payouts/preparation?landlord_id={$this->mixte->id}&period_start=2026-09-01&period_end=2026-09-30")->assertOk()->json('data');

        $this->assertEquals([200_000, 180_000], [$data['totals']['gross'], $data['totals']['net']]);
        $this->assertEquals([['currency' => 'EUR', 'gross' => 1_000, 'commission' => 100, 'fees' => 0, 'net' => 900]], $data['other_currencies']);
        $ids = array_column($data['lines']['lease_payments'], 'id');
        $this->assertNotContains($euros, $ids, 'les lignes proposées au reversement sont celles de la devise de l’agence');

        $this->postJson('/api/payouts', ['landlord_id' => $this->mixte->id, 'lease_payment_ids' => [...$ids, $euros]])
            ->assertUnprocessable()->assertJsonPath('code', 'payout.mixed_currencies');
        $this->postJson('/api/payouts', ['landlord_id' => $this->mixte->id, 'lease_payment_ids' => $ids])->assertCreated();
    }
}
