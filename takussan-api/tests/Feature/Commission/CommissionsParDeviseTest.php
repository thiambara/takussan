<?php

namespace Tests\Feature\Commission;

use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\CommissionEntry;
use App\Models\Enums\CommissionEntryStatus;
use App\Models\Lease;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P268.07 (TCK-3244) — les commissions dues, gagnées et payées se rendent par devise : une ligne en EUR ne
 * change jamais un montant en XOF, et deux devises ne se paient pas ensemble.
 */
class CommissionsParDeviseTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $admin;

    private User $agent;

    private CommissionEntry $enFrancs;

    protected function setUp(): void
    {
        parent::setUp();
        Carbon::setTestNow(Carbon::parse('2026-11-11 15:00:00', 'Africa/Dakar'));
        $this->agency = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agency);
        $this->agent = $this->agencyAgent($this->agency);
        $this->enFrancs = $this->ligne(60_000, 'XOF');
    }

    private function ligne(float $montant, string $devise, CommissionEntryStatus $statut = CommissionEntryStatus::Due): CommissionEntry
    {
        return CommissionEntry::factory()->create([
            'agency_id' => $this->agency->id,
            'lease_id' => Lease::factory()->create(['agency_id' => $this->agency->id])->id,
            'beneficiary_id' => $this->agent->id,
            'amount' => $montant,
            'currency' => $devise,
            'status' => $statut,
            'paid_at' => $statut === CommissionEntryStatus::Paid ? '2026-11-10 10:00:00' : null,
            'earned_at' => '2026-11-05 10:00:00',
        ]);
    }

    public function test_une_ligne_en_euros_ne_change_pas_le_du_en_francs(): void
    {
        $this->ligne(300, 'EUR');
        $this->ligne(40, 'EUR', CommissionEntryStatus::Paid);
        $this->actingAsApi($this->admin);

        $totaux = $this->getJson('/api/commissions')->assertOk()->json('meta.totals');
        $this->assertEquals([60_000, 0, 'XOF'], [$totaux['due'], $totaux['paid'], $totaux['currency']]);
        $this->assertEquals([['currency' => 'EUR', 'due' => 300, 'paid' => 40, 'cancelled' => 0]], $totaux['other_currencies']);

        $point = $this->getJson('/api/commissions/summary?month=2026-11')->assertOk()->json('data');
        $this->assertCount(1, $point, 'une ligne par bénéficiaire, pas une par devise');
        $this->assertEquals([60_000, 2, 0, 0, 'XOF'], [$point[0]['due_amount'], $point[0]['due_count'], $point[0]['paid_month'], $point[0]['paid_year'], $point[0]['currency']]);
        $this->assertEquals([['currency' => 'EUR', 'due_amount' => 300, 'paid_month' => 40, 'paid_year' => 40]], $point[0]['other_currencies']);

        $equipe = $this->getJson("/api/agencies/{$this->agency->id}/team-performance?period=2026-11")->assertOk()->json('data');
        $moi = collect($equipe['agents'])->firstWhere('user_id', $this->agent->id);
        foreach ([$moi, $equipe['totals']] as $bloc) {
            $this->assertEquals([60_000, 'XOF'], [$bloc['commissions_earned'], $bloc['currency']]);
            $this->assertEquals([['currency' => 'EUR', 'commissions_earned' => 340]], $bloc['other_currencies']);
        }

        $membre = collect($this->getJson('/api/users?include=team_summary&filter[role]=agent')->assertOk()->json('data'))->firstWhere('id', $this->agent->id);
        $this->assertEquals(60_000, $membre['commissions_due_amount']);
        $this->assertEquals([['currency' => 'EUR', 'commissions_due_amount' => 300]], $membre['other_currencies']);

        $fiche = $this->getJson("/api/agencies/{$this->agency->id}/team/{$this->agent->id}")->assertOk()->json('data.commissions_due');
        $this->assertEquals([60_000, 'XOF', 2], [$fiche['amount'], $fiche['currency'], $fiche['leases']]);
        $this->assertEquals([['currency' => 'EUR', 'amount' => 300]], $fiche['other_currencies']);
    }

    public function test_une_seule_devise_garde_la_forme_d_avant(): void
    {
        $this->actingAsApi($this->admin);

        $this->assertArrayNotHasKey('other_currencies', $this->getJson('/api/commissions')->assertOk()->json('meta.totals'));
        $this->assertArrayNotHasKey('other_currencies', $this->getJson('/api/commissions/summary')->assertOk()->json('data.0'));
    }

    public function test_le_tableau_de_l_agent_rend_ses_commissions_par_devise(): void
    {
        $this->ligne(300, 'EUR');
        $this->ligne(40, 'EUR', CommissionEntryStatus::Paid);
        $this->actingAsApi($this->agent);

        $reponse = $this->getJson('/api/dashboard/agent?include=timeseries&months=2')->assertOk();

        $this->assertEquals([
            'currency' => 'XOF', 'commissions_month' => 60_000, 'commissions_year' => 60_000, 'commissions_upcoming' => 60_000,
            'other_currencies' => [['currency' => 'EUR', 'commissions_month' => 340, 'commissions_year' => 340, 'commissions_upcoming' => 300]],
        ], $reponse->json('data.finance'));
        $this->assertEquals([0, 60_000], $reponse->json('timeseries.commissions'));
        $this->assertEquals([['currency' => 'EUR', 'commissions' => [0, 340]]], $reponse->json('timeseries.other_currencies'));
        $this->assertStringContainsString('"currency":"EUR"', (string) $this->getJson('/api/dashboard/me')->assertOk()->getContent());
    }

    public function test_le_tableau_de_l_agent_sur_son_agence_separe_aussi_les_devises(): void
    {
        foreach (['XOF' => 50_000, 'EUR' => 500] as $devise => $commission) {
            Lease::factory()->active()->create([
                'agency_id' => $this->agency->id, 'currency' => $devise, 'commission_amount' => $commission, 'signed_at' => '2026-11-03 10:00:00',
            ]);
        }
        $this->actingAsApi($this->admin);

        $finance = $this->getJson('/api/dashboard/agent?scope=agency')->assertOk()->json('data.finance');

        $this->assertEquals([50_000, 500], [$finance['commissions_month'], $finance['other_currencies'][0]['commissions_month']]);
    }

    public function test_payer_ensemble_deux_devises_est_refuse_et_rien_n_est_paye(): void
    {
        $enEuros = $this->ligne(300, 'EUR');
        $this->actingWithStepUp($this->admin);

        $this->postJson('/api/commissions/settle', [
            'beneficiary_id' => $this->agent->id, 'entry_ids' => [$this->enFrancs->id, $enEuros->id],
            'paid_at' => '2026-11-10', 'payment_method' => 'wave', 'payment_reference' => 'WAVE-1',
        ], ['Accept-Language' => 'fr'])->assertStatus(422)
            ->assertJsonPath('code', 'commission.mixed_currencies')
            ->assertJsonPath('message', 'Ces commissions sont dans des devises différentes : payez-les séparément.');

        foreach ([$this->enFrancs, $enEuros] as $ligne) {
            $this->assertSame([CommissionEntryStatus::Due, null], [$ligne->fresh()->status, $ligne->fresh()->paid_at]);
        }
        $this->assertSame(0, AppNotification::query()->where('user_id', $this->agent->id)->count());

        $this->postJson('/api/commissions/settle', [
            'beneficiary_id' => $this->agent->id, 'entry_ids' => [$enEuros->id],
            'paid_at' => '2026-11-10', 'payment_method' => 'wave', 'payment_reference' => 'WAVE-2',
        ])->assertOk();
    }
}
