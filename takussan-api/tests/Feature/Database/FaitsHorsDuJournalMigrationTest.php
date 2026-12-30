<?php

namespace Tests\Feature\Database;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\OwnerProfileStatus;
use App\Models\Lease;
use App\Models\Profiles\OwnerProfile;
use App\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

/**
 * TCK-4093 (ADR-0175) — les révisions, suspensions, mois sans loyer et départs que le journal porte encore sont repris dans
 * leur place à eux, et la migration se défait puis se rejoue.
 */
class FaitsHorsDuJournalMigrationTest extends TestCase
{
    use RefreshDatabase;

    public function test_ce_que_le_journal_porte_encore_est_repris(): void
    {
        /** @var Migration $migration */
        $migration = require database_path('migrations/2026_12_27_393010_keep_facts_read_by_calculations_out_of_the_activity_log.php');
        $auteur = User::factory()->create();
        $bail = Lease::factory()->active()->create();
        [$levee, $enCours] = [Agency::factory()->create(), Agency::factory()->create(['status' => AgencyStatus::Suspended])];
        $parti = OwnerProfile::factory()->create(['status' => OwnerProfileStatus::Inactive]);

        $migration->down();
        $this->assertFalse(Schema::hasTable('lease_rent_reviews'));
        $this->assertFalse(Schema::hasTable('agency_suspensions'));
        $this->assertFalse(Schema::hasColumn('leases', 'unbilled_months'));
        $this->assertFalse(Schema::hasColumn('owner_profiles', 'departed_at'));

        $this->travelTo('2026-06-01 10:00:00');
        activity('Lease')->performedOn($bail)->causedBy($auteur)->event('lease_rent_reviewed')->withProperties([
            'old_rent' => 100_000, 'new_rent' => 110_000, 'reason' => 'Révision', 'effective_date' => '2026-07-01', 'variation_pct' => 10, 'forced' => false,
        ])->log('lease_rent_reviewed');
        foreach ([['2026-03', '2026-04'], ['2026-05']] as $mois) {
            activity('Lease')->performedOn($bail)->event('lease_schedule_gap')->withProperties(['months' => $mois])->log('lease_schedule_gap');
        }
        activity('Membership')->performedOn($parti)->event('owner_departed')->log('owner_departed');
        foreach ([$levee, $enCours] as $agence) {
            activity('Agency')->performedOn($agence)->event('super_admin_agency_suspended')->withProperties(['reason' => 'Plaintes'])->log('suspendue');
        }
        $this->travelTo('2026-06-11 10:00:00');
        activity('Agency')->performedOn($levee)->event('super_admin_agency_reinstated')->log('levée');

        $migration->up();

        $revision = DB::table('lease_rent_reviews')->sole();
        $this->assertSame([$bail->id, $auteur->id, '100000.00', '110000.00', '2026-07-01', 'Révision', '2026-06-01 10:00:00'], [
            $revision->lease_id, $revision->reviewed_by_id, $revision->old_rent, $revision->new_rent, $revision->effective_date, $revision->reason, $revision->created_at,
        ]);
        $this->assertSame(['2026-03', '2026-04', '2026-05'], $bail->fresh()->unbilled_months);
        $this->assertSame('2026-06-01 10:00:00', $parti->fresh()->departed_at->toDateTimeString());
        $suspensions = DB::table('agency_suspensions')->orderBy('id')->get()->keyBy('agency_id');
        $this->assertSame(['2026-06-01 10:00:00', '2026-06-11 10:00:00', 'Plaintes'], [$suspensions[$levee->id]->started_at, $suspensions[$levee->id]->ended_at, $suspensions[$levee->id]->reason]);
        $this->assertNull($suspensions[$enCours->id]->ended_at);
    }
}
