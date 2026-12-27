<?php

namespace Tests\Feature\Accounting;

use App\Models\BankStatementLine;
use App\Models\Enums\BankStatementLineMatchStatus;
use App\Models\LeasePayment;
use App\Services\Accounting\ReconciliationManager;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Tests\ApiTestCase;
use Tests\Support\RapprochementFixture;

/**
 * TCK-3196 (P258.07) — un paiement ne se rapproche que d'UNE ligne. Chaque écriture du rapprochement
 * verrouille le paiement, PUIS la ligne ({@see ReconciliationManager}), et délier ou ignorer une ligne ne
 * libère que le paiement qui la désigne.
 *
 * L'ordre des requêtes est la propriété observable, comme dans `DoubleEnvoiVerrouilleLaLigneMereTest` :
 * deux connexions réelles ne se voient pas sous `RefreshDatabase`.
 */
class ReconciliationVerrousTest extends ApiTestCase
{
    use RapprochementFixture, RefreshDatabase;

    private ReconciliationManager $manager;

    protected function setUp(): void
    {
        parent::setUp();
        $this->setUpRapprochement();
        $this->manager = app(ReconciliationManager::class);
    }

    /** @return list<string> les tables verrouillées ou écrites par le geste, dans l'ordre */
    private function verrous(callable $geste): array
    {
        $vus = [];
        $ecoute = true;
        DB::listen(function (QueryExecuted $q) use (&$vus, &$ecoute): void {
            $sql = strtolower($q->sql);
            if ($ecoute && preg_match('/(?:from|update) "(lease_payments|bank_statement_lines)"/', $sql, $m) === 1
                && (str_contains($sql, 'for update') || str_starts_with($sql, 'update'))) {
                $vus[] = $m[1];
            }
        });
        $geste();
        $ecoute = false;

        return $vus;
    }

    /** @param  list<string>  $vus */
    private function assertPaiementPuisLigne(array $vus): void
    {
        $this->assertSame(['lease_payments', 'bank_statement_lines'], array_slice(array_values(array_unique($vus)), 0, 2), implode(', ', $vus));
    }

    /** L'état double qu'une course laissait : deux lignes confirmées sur le paiement, qui désigne la première. */
    private function etatDouble(): array
    {
        $payment = $this->leasePayment();
        $confirmee = ['match_status' => BankStatementLineMatchStatus::Confirmed, 'confirmed_at' => now(), 'confirmed_by' => $this->admin->id];
        [$a, $b] = [$this->suggestedLine($payment, 95, $confirmee), $this->suggestedLine($payment, 95, $confirmee)];
        $payment->update(['bank_reconciled_at' => '2026-11-11', 'bank_statement_line_id' => $a->id]);

        return [$payment, $a, $b];
    }

    public function test_chaque_ecriture_verrouille_le_paiement_puis_la_ligne(): void
    {
        $payment = $this->leasePayment();
        $line = $this->suggestedLine($payment, 95);

        $this->assertPaiementPuisLigne($this->verrous(fn () => $this->manager->confirmMatch($line, $payment, $this->admin)));
        $this->assertPaiementPuisLigne($this->verrous(fn () => $this->manager->unmatch($line->fresh(), $this->admin)));

        $this->manager->confirmMatch($line->fresh(), $payment->fresh(), $this->admin);
        $this->assertPaiementPuisLigne($this->verrous(fn () => $this->manager->ignore($line->fresh(), $this->admin)));
    }

    public function test_le_lot_verrouille_tous_ses_paiements_avant_ses_lignes(): void
    {
        $statement = $this->statement();
        // Les paiements dans l'ordre inverse des lignes : l'ordre des verrous est celui des identifiants.
        [$p1, $p2] = [$this->leasePayment(['amount' => 1_000]), $this->leasePayment(['amount' => 2_000])];
        $lignes = [$this->suggestedLine($p2, 95, statement: $statement)->id, $this->suggestedLine($p1, 95, statement: $statement)->id];

        $vus = $this->verrous(fn () => $this->manager->confirmSuggestedBatch($this->agency, $lignes, $this->admin));

        $this->assertPaiementPuisLigne($vus);
        $this->assertSame(2, LeasePayment::query()->whereKey([$p1->id, $p2->id])->whereNotNull('bank_reconciled_at')->count());
    }

    /** Une confirmation concurrente entre la lecture du paiement par l'appelant et le verrou : la seconde est refusée. */
    public function test_la_seconde_confirmation_est_refusee(): void
    {
        $payment = $this->leasePayment();
        [$a, $b] = [$this->suggestedLine($payment, 95), $this->suggestedLine($payment, 95)];
        $luAvant = LeasePayment::query()->findOrFail($payment->id);
        $this->manager->confirmMatch($a, $payment, $this->admin);

        try {
            $this->manager->confirmMatch($b, $luAvant, $this->admin);
            $this->fail('la seconde confirmation devait être refusée');
        } catch (ValidationException $e) {
            $this->assertSame([__('reconciliation.validation.already_reconciled')], $e->errors()['payment']);
        }

        $this->assertSame(1, BankStatementLine::query()->where('match_status', BankStatementLineMatchStatus::Confirmed)->count());
    }

    public function test_delier_ou_ignorer_ne_libere_que_le_paiement_qui_designe_la_ligne(): void
    {
        foreach (['unmatch' => BankStatementLineMatchStatus::Unmatched, 'ignore' => BankStatementLineMatchStatus::Ignored] as $geste => $statut) {
            [$payment, $a, $b] = $this->etatDouble();

            $this->manager->{$geste}($b, $this->admin);
            $this->assertSame($statut, $b->fresh()->match_status);
            $this->assertSame($a->id, (int) $payment->fresh()->bank_statement_line_id, "{$geste} : la première garde son paiement");
            $this->assertNotNull($payment->fresh()->bank_reconciled_at);

            $this->manager->{$geste}($a, $this->admin);
            $this->assertNull($payment->fresh()->bank_statement_line_id);
            $this->assertNull($payment->fresh()->bank_reconciled_at);
        }
    }

    /** La ligne passée par l'appelant a vieilli : c'est l'état relu sous verrou qui dit quel paiement libérer. */
    public function test_delier_lit_la_ligne_sous_verrou(): void
    {
        $payment = $this->leasePayment();
        $line = $this->suggestedLine($payment, 95);
        $vieille = $line->fresh();
        $this->manager->confirmMatch($line, $payment, $this->admin);

        $this->manager->ignore($vieille, $this->admin);

        $this->assertNull($payment->fresh()->bank_statement_line_id);
        $this->assertSame(BankStatementLineMatchStatus::Ignored, $line->fresh()->match_status);
    }
}
