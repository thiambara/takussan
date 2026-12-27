<?php

namespace Tests\Feature\Accounting;

use App\Models\BankStatementLine;
use App\Models\Enums\BankStatementLineDirection;
use App\Models\Enums\BankStatementLineMatchStatus;
use App\Models\Enums\BankStatementStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\LeasePayment;
use App\Models\Payout;
use App\Services\Accounting\ReconciliationMatcher;
use App\Services\Payments\DuplicatePayments;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\ApiTestCase;
use Tests\Support\RapprochementFixture;

/**
 * P352.03 et P352.04 (ADR-0159, points 10 et 11) — un doublon encaissé par l'agence a son propre crédit au relevé, puis son propre
 * débit quand elle le rend.
 */
class RapprochementDUnDoublonTest extends ApiTestCase
{
    use RapprochementFixture, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpRapprochement();
    }

    /** @return array<string, mixed> */
    private function entree(string $txn = 'cs_double', int $montant = 100_000, array $en = []): array
    {
        return ['transaction_id' => $txn, 'amount' => $montant, 'currency' => 'XOF', 'at' => '2026-11-12T09:00:00+00:00', 'integration_id' => 1, 'by_platform' => false, ...$en];
    }

    /** Un loyer réglé par virement, puis un paiement en ligne en double. */
    private function loyerEtDoublon(array $en = [], array $attributs = []): LeasePayment
    {
        return $this->leasePayment($attributs + ['reference_number' => 'LP-352', 'metadata' => $this->manuallySettled() + ['gateway_duplicate_payment' => [$this->entree(en: $en)]]]);
    }

    private function credit(string $reference, string $jour, int $montant = 100_000, array $en = []): BankStatementLine
    {
        return BankStatementLine::factory()->create($en + [
            'bank_statement_id' => $this->statement()->id, 'amount' => $montant, 'currency' => 'XOF', 'posted_at' => $jour,
            'direction' => BankStatementLineDirection::Credit, 'label' => 'VIREMENT RECU', 'reference' => $reference, 'counterparty' => null,
        ]);
    }

    private function confirmer(BankStatementLine $ligne, LeasePayment $loyer, ?string $part)
    {
        return $this->actingAsApi($this->admin)->postJson("/api/bank-statement-lines/{$ligne->id}/match", [
            'payment_type' => $part === null ? 'lease_payment' : 'lease_payment_duplicate', 'payment_id' => $loyer->id, 'part' => $part,
        ]);
    }

    public function test_chaque_credit_va_au_sien_et_le_doublon_reste_a_rembourser(): void
    {
        $loyer = $this->loyerEtDoublon();
        $virement = $this->credit('LP-352', '2026-11-10');
        $enLigne = $this->credit('cs_double', '2026-11-12');

        $matcher = app(ReconciliationMatcher::class);
        $this->assertSame([$loyer->id, null], [$matcher->suggestFor($virement)?->paymentId, $matcher->suggestFor($virement)?->part]);
        $this->assertSame([$loyer->id, 'duplicate:0'], [$matcher->suggestFor($enLigne)?->paymentId, $matcher->suggestFor($enLigne)?->part]);

        $this->confirmer($virement, $loyer, null)->assertOk()->assertJsonPath('data.matched_payment_type', 'lease_payment');
        $this->confirmer($enLigne, $loyer, 'duplicate:0')->assertOk()
            ->assertJsonPath('data.matched_payment_type', 'lease_payment_duplicate')
            ->assertJsonPath('data.matched_part', 'duplicate:0')
            ->assertJsonPath('data.matched_payment_status', 'to_refund');

        $loyer->refresh();
        $this->assertSame([PaymentStatus::Paid, (int) $virement->id], [$loyer->status, (int) $loyer->bank_statement_line_id], 'le loyer garde sa ligne');
        $this->assertSame((int) $enLigne->id, (int) $loyer->metadata['gateway_duplicate_payment'][0]['bank_statement_line_id']);
        $this->assertTrue(DuplicatePayments::anyRefundPending($loyer->metadata));

        // Délier rend la somme au rapprochement.
        $this->deleteJson("/api/bank-statement-lines/{$enLigne->id}/match")->assertSuccessful();
        $this->assertNull($loyer->refresh()->metadata['gateway_duplicate_payment'][0]['bank_statement_line_id']);
        $this->assertSame((int) $virement->id, (int) $loyer->bank_statement_line_id);
    }

    public function test_un_doublon_de_la_plateforme_ou_une_part_n_attend_aucun_credit(): void
    {
        $plateforme = $this->loyerEtDoublon(['by_platform' => true], ['bank_reconciled_at' => '2026-11-10']);
        $part = $this->loyerEtDoublon(['kind' => 'late_fee'], ['bank_reconciled_at' => '2026-11-10', 'reference_number' => 'LP-353']);
        $ligne = $this->credit('cs_double', '2026-11-12');

        $this->assertNull(app(ReconciliationMatcher::class)->suggestFor($ligne));
        $this->confirmer($ligne, $plateforme, 'duplicate:0')->assertStatus(422);
        $this->confirmer($ligne, $part, 'duplicate:0')->assertStatus(422);
        $this->confirmer($ligne, $part, 'duplicate:7')->assertStatus(422);
    }

    public function test_deux_candidats_a_egalite_ne_proposent_rien_et_la_recherche_les_nomme(): void
    {
        $a = $this->loyerEtDoublon(['transaction_id' => 'cs_a'], ['bank_reconciled_at' => '2026-11-10', 'reference_number' => 'LP-A']);
        $b = $this->loyerEtDoublon(['transaction_id' => 'cs_b'], ['bank_reconciled_at' => '2026-11-10', 'reference_number' => 'LP-B']);
        $ligne = $this->credit('SANS-REFERENCE', '2026-11-12');

        $this->assertNull(app(ReconciliationMatcher::class)->suggestFor($ligne));

        $trouves = $this->actingAsApi($this->admin)->getJson("/api/agencies/{$this->agency->id}/bank-statements/payment-search?amount=100000&direction=credit&currency=XOF")->assertOk()->json('data');
        $doublons = array_values(array_filter($trouves, fn (array $c): bool => $c['type'] === 'lease_payment_duplicate'));
        $this->assertEqualsCanonicalizing([$a->id, $b->id], array_column($doublons, 'id'));
        $this->assertSame(['duplicate:0', 'to_refund'], [$doublons[0]['part'], $doublons[0]['status']]);
    }

    /** P352.04 — encaissé puis rendu : les deux lignes ont leur pendant, rien n'est ignoré. */
    public function test_le_releve_se_solde_sans_ligne_ignoree(): void
    {
        $loyer = $this->loyerEtDoublon(attributs: ['bank_reconciled_at' => '2026-11-10']);
        $credit = $this->credit('cs_double', '2026-11-12');
        $releve = $credit->statement;
        $this->confirmer($credit, $loyer, 'duplicate:0')->assertOk();

        $this->admin->forceFill(['two_factor_enabled' => true, 'two_factor_secret' => self::TEST_TWO_FACTOR_SECRET])->save();
        $this->actingAsWithStepUp($this->admin->fresh());
        $this->postJson("/api/lease-payments/{$loyer->id}/duplicate-refunded")->assertOk();
        $constate = Payout::query()->sole();
        $debit = $this->credit('REMB', '2026-11-18', en: ['bank_statement_id' => $releve->id, 'direction' => BankStatementLineDirection::Debit]);

        $this->assertSame([$constate->id], [app(ReconciliationMatcher::class)->suggestFor($debit)?->paymentId]);
        $this->postJson("/api/bank-statement-lines/{$debit->id}/match", ['payment_type' => 'payout', 'payment_id' => $constate->id])->assertOk();

        $this->assertSame(0, $releve->lines()->where('match_status', BankStatementLineMatchStatus::Ignored)->count());
        $this->postJson("/api/bank-statements/{$releve->id}/finalize")->assertOk();
        $this->assertSame(BankStatementStatus::Reconciled, $releve->refresh()->status);
        $this->assertSame('refunded', $this->getJson("/api/bank-statements/{$releve->id}/lines")->assertOk()->json('data.0.matched_payment_status'));
    }

    public function test_une_echeance_annulee_ne_se_rapproche_pas(): void
    {
        $annulee = $this->loyerEtDoublon(attributs: ['status' => PaymentStatus::Cancelled, 'paid_at' => null]);
        $ligne = $this->credit('LP-352', '2026-11-10');

        $this->assertNotSame([$annulee->id, null], [app(ReconciliationMatcher::class)->suggestFor($ligne)?->paymentId, app(ReconciliationMatcher::class)->suggestFor($ligne)?->part]);
        $this->confirmer($ligne, $annulee, null)->assertStatus(422);
        $this->assertNull($annulee->refresh()->bank_statement_line_id);
    }
}
