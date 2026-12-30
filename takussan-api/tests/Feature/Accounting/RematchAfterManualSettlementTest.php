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
use App\Models\Integration;
use App\Models\LeasePayment;
use App\Services\Accounting\ReconciliationMatcher;
use App\Services\Payments\PaymentGatewayService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Tests\ApiTestCase;
use Tests\Support\LeaseDueFixture;
use Tests\Support\RapprochementFixture;

/**
 * TCK-3463 (P281.07) — un encaissement saisi à la main après l'import du relevé rejoue le rapprochement des lignes
 * qu'il peut expliquer ({@see RematchAfterManualSettlementJob}). Avant, sa ligne restait `unmatched` pour toujours.
 * TCK-3739 (P315.04) — un paiement en ligne qui se solde aussi.
 */
class RematchAfterManualSettlementTest extends ApiTestCase
{
    use LeaseDueFixture, RapprochementFixture, RefreshDatabase;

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

    /** Une intégration Wave de l'agence, et le checkout `$transaction` ouvert le 1er novembre. */
    private function checkout(string $transaction, float $montant, array $entree = []): array
    {
        $this->waveSecret = 'secret-wave';
        $integration = Integration::query()->where('agency_id', $this->agency->id)->first() ?? Integration::factory()->create([
            'agency_id' => $this->agency->id, 'provider' => 'wave', 'is_active' => true, 'credentials' => ['api_key' => 'k', 'webhook_secret' => $this->waveSecret],
        ]);
        $ouvert = ['transaction_id' => $transaction, 'provider' => 'wave', 'integration_id' => $integration->id, 'initiated_at' => '2026-11-01T09:00:00+00:00'];

        return ['gateway' => $ouvert + ['transactions' => [$ouvert + $entree + ['amount' => $montant]]]];
    }

    /** TCK-3739 (P315.04) — confirmé dix jours plus tard, le paiement en ligne est proposé à son crédit, sans rien confirmer. */
    public function test_un_loyer_paye_en_ligne_et_confirme_tard_est_propose_a_sa_ligne(): void
    {
        $line = $this->ligne(['posted_at' => '2026-11-11', 'reference' => null]);
        $payment = $this->echeance(['transaction_id' => 'wave_1', 'metadata' => $this->checkout('wave_1', 88_000)]);

        $this->waveWebhook('wave_1', 88_000, whenCompleted: '2026-11-10T10:00:00Z')->assertOk();

        $line->refresh();
        $this->assertSame(BankStatementLineMatchStatus::Suggested, $line->match_status);
        $this->assertSame([LeasePayment::class, $payment->id], [$line->matched_payment_type, (int) $line->matched_payment_id]);
        $this->assertNull($line->confirmed_at);
        $this->assertNull($payment->fresh()->bank_reconciled_at);
    }

    public function test_un_acompte_paye_en_ligne_est_propose_a_sa_ligne(): void
    {
        $line = $this->ligne(['amount' => 45_000, 'reference' => null]);
        $acompte = BookingPayment::factory()->create([
            'booking_id' => $this->booking()->id, 'payer_id' => $this->payer->id, 'amount' => 45_000, 'currency' => 'XOF', 'paid_at' => null,
            'status' => PaymentStatus::Pending, 'transaction_id' => 'wave_2', 'metadata' => $this->checkout('wave_2', 45_000),
        ]);

        $this->waveWebhook('wave_2', 45_000, whenCompleted: '2026-11-10T10:00:00Z')->assertOk();

        $this->assertSame(PaymentStatus::Paid, $acompte->fresh()->status);
        $line->refresh();
        $this->assertSame([BankStatementLineMatchStatus::Suggested, BookingPayment::class], [$line->match_status, $line->matched_payment_type]);
    }

    /** La pénalité payée seule arrive par son propre versement (TCK-2793) : à son montant, autour de sa propre date. */
    public function test_la_penalite_payee_seule_en_ligne_est_proposee_a_sa_ligne(): void
    {
        $line = $this->ligne(['amount' => 5_000, 'reference' => null, 'posted_at' => '2026-11-16']);
        $payment = $this->leasePayment([
            'amount' => 88_000, 'paid_at' => '2026-11-02 09:00:00', 'late_fee_amount' => 5_000, 'late_fee_applied_at' => '2026-11-01 00:00:00',
            'metadata' => $this->checkout('wave_3', 5_000, ['subject' => 'late_fee', 'late_fee_included' => true, 'late_fee_amount' => 5_000]),
        ]);

        $this->waveWebhook('wave_3', 5_000, whenCompleted: '2026-11-15T10:00:00Z')->assertOk();

        $line->refresh();
        $this->assertSame(BankStatementLineMatchStatus::Suggested, $line->match_status);
        $this->assertSame([$payment->id, LeasePayment::PART_LATE_FEE], [(int) $line->matched_payment_id, $line->matched_part]);
    }

    /** Déjà soldé, une vérification forcée ne relance rien. */
    public function test_un_paiement_en_ligne_deja_solde_ne_rejoue_rien(): void
    {
        $payment = $this->echeance(['transaction_id' => 'wave_1', 'metadata' => $this->checkout('wave_1', 88_000)]);
        Queue::fake([RematchAfterManualSettlementJob::class]);

        $this->waveWebhook('wave_1', 88_000)->assertOk();
        $this->fakeWave()->reglerALaVerification();
        $this->assertSame('success', app(PaymentGatewayService::class)->verify($payment->fresh())?->status);

        Queue::assertPushedTimes(RematchAfterManualSettlementJob::class, 1);
    }

    public function test_un_paiement_en_attente_ne_rejoue_rien(): void
    {
        $line = $this->ligne();
        $payment = $this->echeance();

        RematchAfterManualSettlementJob::dispatchSync($payment::class, $payment->id);

        $this->assertSame(BankStatementLineMatchStatus::Unmatched, $line->fresh()->match_status);
    }
}
