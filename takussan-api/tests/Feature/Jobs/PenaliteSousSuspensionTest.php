<?php

namespace Tests\Feature\Jobs;

use App\Jobs\Lease\ApplyLateFeesJob;
use App\Models\Agency;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\PaymentStatus;
use App\Models\Integration;
use App\Models\LeasePayment;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\Support\LeaseDueFixture;
use Tests\Support\SuspensionDAgence;
use Tests\TestCase;

/**
 * TCK-3613 (P295.02 ; ADR-0048, amendement du 2026-12-25) — un loyer de 150 000 dû le 5, 5 % sans délai de grâce, chez une
 * agence suspendue du 4 au 14 : s'il ne se paie pas en ligne, aucune pénalité pendant la suspension, ni dans les dix
 * jours qu'elle a pris.
 */
class PenaliteSousSuspensionTest extends TestCase
{
    use LeaseDueFixture, RefreshDatabase, SuspensionDAgence;

    private Agency $agence;

    private LeasePayment $loyer;

    private User $agent;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->travelTo(Carbon::parse('2026-12-04 09:00:00'));
        ['agency' => $this->agence, 'payment' => $this->loyer, 'agent' => $this->agent] = $this->leaseDue(payment: [
            'payment_type' => LeasePaymentType::Rent, 'status' => PaymentStatus::Pending, 'due_date' => '2026-12-05',
            'late_fee_amount' => null, 'late_fee_applied_at' => null,
        ]);
    }

    public function test_sans_paiement_en_ligne_la_sequence_ne_laisse_aucune_penalite(): void
    {
        $this->fermerLeEnLigne();
        $this->suspendreParLaConsole($this->agence);

        $this->assertFalse($this->penalise('2026-12-08 02:00:00'));
        Sanctum::actingAs($this->agent);
        $this->encaisser()->assertStatus(423);

        $this->travelTo(Carbon::parse('2026-12-14 09:00:00'));
        $this->leverParLaConsole($this->agence);
        $this->assertFalse($this->penalise('2026-12-14 10:00:00'));
        Sanctum::actingAs($this->agent);
        $this->encaisser()->assertOk();

        $loyer = $this->loyer->fresh();
        $this->assertSame(PaymentStatus::Paid, $loyer->status);
        $this->assertSame(0.0, (float) $loyer->lateFeeOutstanding());
        $this->assertFalse($this->penalise('2026-12-31 02:00:00'));
    }

    // P393.03 — les bornes de la suspension, lues au journal, partaient à 12 mois : la pénalité tombait sur un loyer dispensé.
    public function test_la_grace_rendue_survit_a_la_purge_du_journal(): void
    {
        $this->loyer->forceFill(['due_date' => '2026-12-05'])->save();
        $this->loyer->lease->forceFill(['late_fee_grace_days' => 390])->save();
        $this->fermerLeEnLigne();
        $this->suspendreParLaConsole($this->agence);
        $this->travelTo(Carbon::parse('2026-12-14 09:00:00'));
        $this->leverParLaConsole($this->agence);

        $this->travelTo(Carbon::parse('2028-01-01 04:00:00'));
        $this->artisan('audit:prune-activity-log')->assertSuccessful();

        $this->assertFalse($this->penalise('2028-01-05 02:00:00'), 'la grâce de 390 jours finit le 30 décembre, plus dix jours');
        $this->assertTrue($this->penalise('2028-01-11 02:00:00'));
    }

    public function test_la_grace_est_repoussee_de_la_duree_de_la_suspension_puis_la_penalite_tombe(): void
    {
        $this->fermerLeEnLigne();
        $this->suspendreParLaConsole($this->agence);
        $this->travelTo(Carbon::parse('2026-12-14 09:00:00'));
        $this->leverParLaConsole($this->agence);

        $this->assertFalse($this->penalise('2026-12-14 23:00:00'));
        $this->assertTrue($this->penalise('2026-12-15 02:00:00'));
    }

    public function test_une_penalite_deja_posee_ne_se_retire_pas(): void
    {
        $this->fermerLeEnLigne();
        $this->assertTrue($this->penalise('2026-12-05 02:00:00'));
        $this->suspendreParLaConsole($this->agence);

        $this->assertTrue($this->penalise('2026-12-08 02:00:00'));
    }

    public function test_paiement_en_ligne_offert_la_penalite_ne_change_pas(): void
    {
        $this->suspendreParLaConsole($this->agence);

        $this->assertTrue($this->penalise('2026-12-05 02:00:00'));
    }

    public function test_agence_active_sans_paiement_en_ligne_la_penalite_ne_change_pas(): void
    {
        $this->fermerLeEnLigne();

        $this->assertTrue($this->penalise('2026-12-05 02:00:00'));
    }

    private function fermerLeEnLigne(): void
    {
        Integration::query()->where('agency_id', $this->agence->id)->update(['is_active' => false]);
    }

    private function penalise(string $quand): bool
    {
        $this->travelTo(Carbon::parse($quand));
        app()->call([new ApplyLateFeesJob, 'handle']);

        return $this->loyer->fresh()->late_fee_applied_at !== null;
    }

    private function encaisser()
    {
        return $this->postJson("/api/lease-payments/{$this->loyer->id}/mark-paid", ['payment_method' => 'cash']);
    }
}
