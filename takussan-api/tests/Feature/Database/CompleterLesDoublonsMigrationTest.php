<?php

namespace Tests\Feature\Database;

use App\Models\Agency;
use App\Models\BookingPayment;
use App\Models\Integration;
use App\Models\Invoice;
use App\Models\LeasePayment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** TCK-4050 (ADR-0159, points 7, 9 et 10) — les doublons d'avant apprennent qui les a encaissés, et `down()` les rend tels quels. */
class CompleterLesDoublonsMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_les_doublons_d_avant_sont_completes_puis_rendus(): void
    {
        $agence = Integration::factory()->create(['agency_id' => Agency::factory()->create()->id, 'provider' => 'wave']);
        $plateforme = Integration::factory()->create(['agency_id' => null, 'provider' => 'wave']);
        $plateforme->delete();
        $double = fn (string $txn, array $en = []): array => ['transaction_id' => $txn, 'at' => '2026-10-01T10:00:00+00:00', ...$en];

        $loyer = LeasePayment::factory()->create(['amount' => 150_000, 'metadata' => [
            'gateway' => ['integration_id' => $agence->id, 'transactions' => [
                ['transaction_id' => 'a', 'integration_id' => $agence->id, 'amount' => 157_500],
                ['transaction_id' => 'b', 'integration_id' => $plateforme->id, 'amount' => 7_500, 'subject' => 'late_fee'],
            ]],
            'gateway_duplicate_payment' => [
                $double('a', ['amount' => null]), $double('b', ['amount' => 7_500, 'kind' => 'late_fee', 'refunded_at' => '2026-10-02T10:00:00+00:00']),
                $double('a', ['amount' => 7_500, 'kind' => 'late_fee']),
            ],
        ]]);
        $acompte = BookingPayment::factory()->create(['amount' => 30_000, 'metadata' => ['gateway' => ['integration_id' => $plateforme->id], 'gateway_duplicate_payment' => [$double('c')]]]);
        $facture = Invoice::factory()->create(['total_amount' => 50_000, 'metadata' => ['gateway_duplicate_payment' => [$double('d', ['amount' => 49_000])]]]);
        $avant = [$loyer->fresh()->metadata, $acompte->fresh()->metadata];

        $migration = require database_path('migrations/2026_12_27_352010_complete_gateway_duplicate_payment_entries.php');
        $migration->up();
        $apres = $this->doublons($loyer);
        $migration->up();
        $this->assertSame($apres, $this->doublons($loyer), 'rejouée, elle ne change rien');

        $this->assertEquals([157_500, false, $agence->id, null], $this->lu($apres[0]));
        $this->assertEquals([7_500, true, $plateforme->id, true], $this->lu($apres[1]));
        $this->assertEquals([7_500, false, $agence->id, null], $this->lu($apres[2]), 'une part n\'a pas son propre crédit');
        $this->assertEquals([30_000, true, $plateforme->id, null], $this->lu($this->doublons($acompte)[0]));
        $this->assertEquals([49_000, false, null, null], $this->lu($this->doublons($facture)[0]));

        $migration->down();
        $this->assertNull($this->doublons($loyer)[0]['amount'] ?? null);
        $this->assertArrayNotHasKey('by_platform', $this->doublons($loyer)[1]);
        $this->assertEquals($avant[1], $acompte->fresh()->metadata);
    }

    /** @return list<array<string, mixed>> */
    private function doublons(LeasePayment|BookingPayment|Invoice $piece): array
    {
        return $piece->fresh()->metadata['gateway_duplicate_payment'];
    }

    /** @param  array<string, mixed>  $entree */
    private function lu(array $entree): array
    {
        return [$entree['amount'], $entree['by_platform'], $entree['integration_id'], $entree['whole'] ?? null];
    }
}
