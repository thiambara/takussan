<?php

namespace Tests\Feature\Database;

use App\Models\Enums\LeaseStatus;
use App\Models\Lease;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/** TCK-4072 (P372.02) — un bail renouvelé resté sans date de fin reçoit la veille du bail qui l'a relevé. */
class FinDesBauxRenouvelesMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_seul_un_bail_renouvele_sans_fin_et_releve_recoit_une_fin(): void
    {
        /** @var Migration $migration */
        $migration = require database_path('migrations/2026_12_27_372010_end_open_ended_leases_already_renewed.php');
        $bail = fn (LeaseStatus $statut, ?string $fin = null): Lease => Lease::factory()->create(['status' => $statut, 'start_date' => '2025-01-01', 'end_date' => $fin]);
        $releve = function (Lease $parent, LeaseStatus $statut, string $debut): Lease {
            Lease::factory()->create(['status' => $statut, 'renewed_from_lease_id' => $parent->id, 'start_date' => $debut, 'end_date' => null]);

            return $parent;
        };
        $aCorriger = $releve($bail(LeaseStatus::Renewed), LeaseStatus::Terminated, '2026-03-01');
        $memeJour = $releve($bail(LeaseStatus::Renewed), LeaseStatus::Active, '2025-01-01');
        $dejaDate = $releve($bail(LeaseStatus::Renewed, '2025-12-31'), LeaseStatus::Active, '2026-03-01');
        $aSigner = $releve($bail(LeaseStatus::Active), LeaseStatus::PendingSignature, '2026-03-01');

        $migration->up();

        $fin = fn (Lease $l) => $l->fresh()->end_date?->toDateString();
        $this->assertSame(['2026-02-28', '2025-01-01', '2025-12-31', null], [$fin($aCorriger), $fin($memeJour), $fin($dejaDate), $fin($aSigner)]);

        $migration->down();
        $this->assertSame([null, null, '2025-12-31'], [$fin($aCorriger), $fin($memeJour), $fin($dejaDate)]);
        $this->assertArrayNotHasKey('reprise_fin', $aCorriger->fresh()->metadata ?? []);
    }
}
