<?php

namespace Tests\Feature\Accounting;

use App\Jobs\Accounting\MatchBankStatementLinesJob;
use App\Jobs\Accounting\RematchAfterManualSettlementJob;
use App\Models\BankStatement;
use App\Models\BankStatementLine;
use App\Models\BookingPayment;
use App\Models\Enums\BankStatementLineDirection;
use App\Models\Enums\BankStatementLineMatchStatus;
use App\Models\Enums\BankStatementStatus;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\PaymentStatus;
use App\Models\LeasePayment;
use App\Services\Accounting\ReconciliationMatcher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Tests\ApiTestCase;
use Tests\Support\RapprochementFixture;

/**
 * TCK-3463 (P281.07) — un encaissement saisi à la main après l'import du relevé rejoue le rapprochement des lignes
 * qu'il peut expliquer ({@see RematchAfterManualSettlementJob}). Avant, sa ligne restait `unmatched` pour toujours.
 */
class RematchAfterManualSettlementTest extends ApiTestCase
{
    use RapprochementFixture, RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpRapprochement();
    }

    /** @param  array<string, mixed>  $attributes */
    private function ligne(array $attributes = [], ?BankStatement $statement = null): BankStatementLine
    {
        return BankStatementLine::factory()->create($attributes + [
            'bank_statement_id' => ($statement ?? $this->statement())->id,
            'amount' => 88_000, 'currency' => 'XOF', 'posted_at' => '2026-11-11',
            'label' => 'VIREMENT RECU', 'reference' => 'LP-88', 'counterparty' => null,
        ]);
    }

    /** @param  array<string, mixed>  $attributes */
    private function echeance(array $attributes = []): LeasePayment
    {
        return $this->leasePayment($attributes + [
            'amount' => 88_000, 'reference_number' => 'LP-88', 'status' => PaymentStatus::Pending,
            'paid_at' => null, 'marked_paid_at' => null, 'metadata' => null,
        ]);
    }

    private function regler(LeasePayment $payment, string $jour = '2026-11-11'): void
    {
        $this->actingAsApi($this->admin)
            ->postJson("/api/lease-payments/{$payment->id}/mark-paid", ['paid_at' => $jour, 'payment_method' => 'bank_transfer'])
            ->assertOk();
    }

    public function test_un_loyer_regle_apres_l_import_est_propose_a_sa_ligne(): void
    {
        $line = $this->ligne();
        $payment = $this->echeance();

        $this->regler($payment);

        $line->refresh();
        $this->assertSame(BankStatementLineMatchStatus::Suggested, $line->match_status);
        $this->assertSame([LeasePayment::class, $payment->id], [$line->matched_payment_type, (int) $line->matched_payment_id]);
        $this->assertSame(95, (int) $line->match_confidence);
        $this->assertNull($line->confirmed_at, 'Rien ne se confirme seul.');
        $this->assertNull($payment->fresh()->bank_reconciled_at);
    }

    public function test_un_paiement_de_reservation_saisi_apres_l_import_aussi(): void
    {
        $line = $this->ligne(['reference' => null, 'amount' => 45_000]);
        $booking = $this->booking();
        $booking->update(['status' => BookingStatus::Confirmed, 'total_amount' => 100_000, 'currency' => 'XOF']);

        $this->actingAsApi($this->admin)->postJson("/api/bookings/{$booking->id}/payments", [
            'amount' => 45_000, 'payment_type' => 'deposit', 'payment_method' => 'bank_transfer', 'paid_at' => '2026-11-11',
        ])->assertCreated();

        $line->refresh();
        $this->assertSame(BankStatementLineMatchStatus::Suggested, $line->match_status);
        $this->assertSame(BookingPayment::class, $line->matched_payment_type);
    }

    /** TCK-833 — la pénalité réglée le jour du loyer arrive dans le même virement : elle change le montant attendu. */
    public function test_la_penalite_reglee_le_meme_jour_que_le_loyer_rejoue_au_montant_entier(): void
    {
        $line = $this->ligne(['amount' => 93_000]);
        $payment = $this->echeance(['late_fee_amount' => 5_000, 'late_fee_applied_at' => '2026-11-10 00:00:00']);
        $this->regler($payment);
        $this->assertSame(BankStatementLineMatchStatus::Unmatched, $line->fresh()->match_status);

        $this->postJson("/api/lease-payments/{$payment->id}/late-fee/mark-paid", ['paid_at' => '2026-11-11'])->assertOk();

        $this->assertSame(BankStatementLineMatchStatus::Suggested, $line->fresh()->match_status);
    }

    public function test_seules_les_lignes_que_le_paiement_explique_sont_rejouees(): void
    {
        $ouvert = $this->statement();
        $intactes = [
            'confirmée' => $this->ligne(['match_status' => BankStatementLineMatchStatus::Confirmed, 'confirmed_at' => now()], $ouvert),
            'ignorée' => $this->ligne(['match_status' => BankStatementLineMatchStatus::Ignored], $ouvert),
            'autre montant' => $this->ligne(['amount' => 87_000], $ouvert),
            'autre devise' => $this->ligne(['currency' => 'EUR'], $ouvert),
            'hors fenêtre' => $this->ligne(['posted_at' => '2026-11-19'], $ouvert),
            'débit' => $this->ligne(['direction' => BankStatementLineDirection::Debit], $ouvert),
            'relevé clos' => $this->ligne([], $this->statement(['status' => BankStatementStatus::Reconciled])),
            'autre agence' => $this->ligne([], $this->statement([], $this->otherAgency)),
        ];
        $avant = array_map(fn (BankStatementLine $l) => $l->refresh()->getAttributes(), $intactes);
        $cible = $this->ligne([], $ouvert);

        Queue::fake([MatchBankStatementLinesJob::class]);
        $this->regler($this->echeance());

        $lots = Queue::pushed(MatchBankStatementLinesJob::class);
        $this->assertSame([[$cible->id]], $lots->map(fn (MatchBankStatementLinesJob $j) => $j->lineIds)->values()->all());

        $lots->first()->handle(app(ReconciliationMatcher::class));
        $this->assertSame(BankStatementLineMatchStatus::Suggested, $cible->fresh()->match_status);
        foreach ($intactes as $cas => $line) {
            $this->assertSame($avant[$cas], $line->refresh()->getAttributes(), $cas);
        }
    }

    /** Le rapprochement tourne désormais pendant que l'admin travaille : une ligne ignorée entre-temps le reste. */
    public function test_une_ligne_traitee_pendant_le_jugement_n_est_pas_reecrite(): void
    {
        $line = $this->ligne();
        $this->leasePayment(['amount' => 88_000, 'reference_number' => 'LP-88', 'paid_at' => '2026-11-11 09:00:00']);

        $fait = false;
        DB::listen(function ($query) use (&$fait, $line): void {
            if (! $fait && str_contains($query->sql, 'from "lease_payments"')) {
                $fait = true;
                DB::table('bank_statement_lines')->where('id', $line->id)->update(['match_status' => 'ignored']);
            }
        });
        MatchBankStatementLinesJob::dispatchSync($line->bank_statement_id, [$line->id]);

        $this->assertTrue($fait);
        $line->refresh();
        $this->assertSame(BankStatementLineMatchStatus::Ignored, $line->match_status);
        $this->assertNull($line->matched_payment_id);
    }

    public function test_un_paiement_en_attente_ne_rejoue_rien(): void
    {
        $line = $this->ligne();
        $payment = $this->echeance();

        RematchAfterManualSettlementJob::dispatchSync($payment::class, $payment->id);

        $this->assertSame(BankStatementLineMatchStatus::Unmatched, $line->fresh()->match_status);
    }
}
