<?php

namespace Tests\Feature\Lease;

use App\Jobs\Lease\ConfirmEarlyTerminationsJob;
use App\Models\Agency;
use App\Models\AppNotification;
use App\Models\Customer;
use App\Models\Enums\InvoiceStatus;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\Profiles\AgencyAdminProfile;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Spatie\Activitylog\Models\Activity;
use Tests\ApiTestCase;
use Tests\Concerns\BuildsMoneyOut;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * P355.02 (TCK-4053 ; ADR-0039, dernier amendement du 2026-12-26) — la facture de l'indemnité ne s'annule pas à part pendant
 * le préavis, qui ne se clôturait plus jamais : l'agence y renonce depuis la fiche du bail.
 */
class RenoncerALIndemniteTest extends ApiTestCase
{
    use BuildsMoneyOut;
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private const MOTIF = 'Départ pour raison de santé.';

    private Agency $agence;

    private User $admin;

    private User $bailleur;

    private User $locataire;

    private Lease $bail;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agence = $this->moneyAgency();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->bailleur = $this->landlordOf($this->agence);
        $this->locataire = User::factory()->create();
        $this->bail = $this->leaseOf($this->agence, $this->bailleur, 10);
        $this->bail->forceFill([
            'tenant_id' => Customer::factory()->create(['agency_id' => $this->agence->id, 'user_id' => $this->locataire->id])->id,
            'monthly_rent' => 200_000, 'early_termination_penalty_months' => 2,
            'start_date' => now()->subMonths(3)->toDateString(), 'end_date' => now()->addYear()->toDateString(),
        ])->save();
        $this->actingAsApi($this->bailleur)->postJson("/api/leases/{$this->bail->id}/early-termination", [
            'effective_date' => now()->addDays(60)->toDateString(),
        ])->assertCreated();
        $this->bail->refresh();
    }

    /** @param  array<string, mixed>  $corps */
    private function renoncer(?User $par = null, array $corps = ['reason' => self::MOTIF]): TestResponse
    {
        return $this->actingAsApi($par ?? $this->admin)->postJson("/api/leases/{$this->bail->id}/early-termination/waive-penalty", $corps);
    }

    private function facture(): Invoice
    {
        return Invoice::query()->findOrFail($this->bail->early_termination_invoice_id);
    }

    public function test_abandonnee_le_preavis_se_clot_a_sa_date_et_la_caution_se_restitue(): void
    {
        $this->renoncer()->assertOk()
            ->assertJsonPath('data.status', LeaseStatus::Terminating->value)
            ->assertJsonPath('data.abilities.waive_exit_penalty', false);

        $this->assertNotNull($this->bail->refresh()->early_termination_penalty_waived_at);
        $this->assertSame(InvoiceStatus::Cancelled, $this->facture()->status);
        $this->assertSame(1, $this->facture()->creditNotes()->count());
        $journal = Activity::query()->where('event', 'lease_exit_penalty_waived')->sole();
        $this->assertSame([self::MOTIF, $this->admin->id], [$journal->properties['reason'], $journal->causer_id]);
        $avis = AppNotification::query()->where('code', 'lease.exit_penalty_waived')->get();
        $this->assertEqualsCanonicalizing([$this->locataire->id, $this->bailleur->id], $avis->pluck('user_id')->all());
        $this->assertArrayNotHasKey('reason', $avis->first()->params);

        $this->travel(61)->days();
        app()->call([new ConfirmEarlyTerminationsJob, 'handle']);
        $this->assertSame(LeaseStatus::Terminated, $this->bail->refresh()->status);
        $this->bail->forceFill(['deposit_amount' => 400_000])->save();
        $this->leasePayment($this->bail, 400_000, LeasePaymentType::Deposit);
        $this->actingAsApi($this->admin)->postJson("/api/leases/{$this->bail->id}/deposit-refund", ['amount' => 400_000])->assertCreated();
    }

    public function test_encore_due_le_bail_reste_en_preavis(): void
    {
        $this->travel(61)->days();
        app()->call([new ConfirmEarlyTerminationsJob, 'handle']);
        $this->assertSame(LeaseStatus::Terminating, $this->bail->refresh()->status);
    }

    public function test_pendant_le_preavis_sa_facture_ne_s_annule_pas_a_part(): void
    {
        $facture = $this->facture();
        $this->actingAsApi($this->admin)->postJson("/api/invoices/{$facture->id}/cancel")
            ->assertStatus(422)->assertJsonPath('code', 'invoice.exit_penalty_in_notice');
        $this->assertSame(InvoiceStatus::Sent, $facture->refresh()->status);
        $this->getJson("/api/invoices/{$facture->id}")->assertOk()->assertJsonPath('data.abilities.cancel', false);

        // Annuler le préavis l'éteint, comme avant.
        $this->actingAsApi($this->bailleur)->deleteJson("/api/leases/{$this->bail->id}/early-termination")->assertOk();
        $this->assertSame(InvoiceStatus::Cancelled, $facture->refresh()->status);
    }

    public function test_reglee_on_n_y_renonce_plus(): void
    {
        $this->actingAsApi($this->admin)->postJson("/api/invoices/{$this->facture()->id}/mark-paid")->assertOk();

        $this->renoncer()->assertStatus(422)->assertJsonPath('code', 'lease.exit_penalty_paid');
        $this->assertFalse($this->droit($this->admin));
    }

    public function test_une_facture_deja_annulee_a_part_se_debloque(): void
    {
        DB::table('invoices')->where('id', $this->bail->early_termination_invoice_id)->update(['status' => InvoiceStatus::Cancelled->value]);

        $this->assertTrue($this->droit($this->admin));
        $this->renoncer()->assertOk();
        $this->assertSame(0, $this->facture()->creditNotes()->count());
        $this->travel(61)->days();
        app()->call([new ConfirmEarlyTerminationsJob, 'handle']);
        $this->assertSame(LeaseStatus::Terminated, $this->bail->refresh()->status);
    }

    public function test_seul_l_administrateur_y_renonce_avec_un_motif_et_une_fois(): void
    {
        $sans2fa = User::factory()->create(['two_factor_enabled' => false, 'two_factor_secret' => null]);
        AgencyAdminProfile::factory()->create(['user_id' => $sans2fa->id, 'agency_id' => $this->agence->id]);
        foreach ([$this->agencyAgent($this->agence), $this->bailleur, $this->locataire, $this->agencyAdmin(Agency::factory()->create()), $sans2fa] as $refuse) {
            // Sans motif : le refus ne dit pas ce que le corps devait porter.
            $this->renoncer($refuse, [])->assertForbidden();
        }
        $this->assertFalse($this->droit($this->bailleur));
        $this->renoncer(corps: ['reason' => ' '])->assertStatus(422)->assertJsonValidationErrors('reason');
        $this->assertNull($this->bail->refresh()->early_termination_penalty_waived_at);

        $this->renoncer()->assertOk();
        $this->renoncer()->assertStatus(422)->assertJsonPath('code', 'lease.exit_penalty_not_due');
    }

    private function droit(User $lecteur): bool
    {
        return $this->actingAsApi($lecteur)->getJson("/api/leases/{$this->bail->id}")->assertOk()->json('data.abilities.waive_exit_penalty');
    }
}
