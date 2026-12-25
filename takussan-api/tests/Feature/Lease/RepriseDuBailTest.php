<?php

namespace Tests\Feature\Lease;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\PaymentFrequency;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Notifications\TenantWelcomeNotification;
use App\Services\Dashboard\PortfolioMetrics;
use App\Services\Dashboard\PortfolioScope;
use App\Services\Export\ExportDataService;
use App\Services\Lease\DepositRemaining;
use App\Services\Lease\GestesDuBail;
use App\Services\Lease\RepriseDuBail;
use App\Services\Model\LeaseService;
use App\Services\Owners\OwnerDeparture;
use App\Services\Payout\OwnerStatementService;
use App\Services\Payout\PayoutPreparationService;
use App\Services\Pdf\DocumentPdfService;
use App\Services\Reporting\AgingBalanceService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * ADR-0152 (P324.01, P324.03, P324.04, P324.06, TCK-3756) — un bail activé après son début déclare ce qui était réglé avant
 * Takussan : la règle de {@see RepriseDuBail}, par les deux voies d'activation et ce que chaque lecture en tire.
 */
class RepriseDuBailTest extends TestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $bailleur;

    private User $locataire;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Storage::fake(config('media-library.disk_name'));
        $this->mock(DocumentPdfService::class, fn ($mock) => $mock->shouldReceive('render')->andReturn('contrat'));
        Carbon::setTestNow('2026-12-10 10:00:00');

        $this->agence = Agency::factory()->create();
        $this->bailleur = User::factory()->withOwnerProfile($this->agence)->create();
        $this->locataire = User::factory()->create();
        Sanctum::actingAs($this->bailleur);
    }

    /** @param  array<string, mixed>  $attributs */
    private function bail(array $attributs = []): Lease
    {
        return Lease::factory()->create($attributs + [
            'property_id' => Property::factory()->create(['user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id])->id,
            'landlord_id' => $this->bailleur->id,
            'tenant_id' => Customer::factory()->create(['user_id' => $this->locataire->id])->id,
            'agency_id' => $this->agence->id,
            'start_date' => '2026-06-01',
            'end_date' => '2027-05-31',
            'monthly_rent' => 200_000,
            'deposit_amount' => 400_000,
        ]);
    }

    /** @param  array<string, mixed>  $declaration */
    private function activer(Lease $bail, array $declaration = []): TestResponse
    {
        return $this->post("/api/leases/{$bail->id}/activate", $declaration + [
            'contract' => UploadedFile::fake()->create('bail.pdf', 20, 'application/pdf'),
        ], ['Accept' => 'application/json']);
    }

    /** @return list<string> les mois `Y-m` des loyers écrits, dans l'ordre */
    private function loyers(Lease $bail): array
    {
        return $bail->payments()->where('payment_type', LeasePaymentType::Rent->value)->orderBy('due_date')->get()
            ->map(fn (LeasePayment $p): string => $p->period_start->format('Y-m'))->all();
    }

    public function test_un_bail_de_juin_regle_jusqu_a_novembre_ne_doit_qu_un_loyer(): void
    {
        $bail = $this->bail();

        $this->activer($bail, ['rent_settled_until' => '2026-11', 'deposit_settled' => '1'])
            ->assertOk()
            ->assertJsonPath('data.settlement.rent_settled_until', '2026-11-01')
            ->assertJsonPath('data.settlement.deposit_settled', true);

        $this->assertSame(['2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'], $this->loyers($bail));
        $this->assertSame(0, $bail->payments()->where('payment_type', LeasePaymentType::Deposit->value)->count());
        $frais = $bail->fresh();
        $this->assertSame($this->bailleur->id, $frais->settlement_declared_by_id);
        $this->assertSame('2026-12-10 10:00:00', $frais->settlement_declared_at->toDateTimeString());

        Carbon::setTestNow('2026-12-11 10:00:00');
        Sanctum::actingAs($this->locataire);
        $this->getJson('/api/me/rent-summary')->assertOk()->assertJsonPath('data.total_due', 200000);
        Sanctum::actingAs($this->bailleur);
        $this->assertSame(200000.0, app(AgingBalanceService::class)->forAgency($this->agence)['total']['amount']);
    }

    public function test_aucun_mois_regle_ecrit_les_sept_loyers_echus_et_la_caution(): void
    {
        $bail = $this->bail();

        $this->activer($bail, ['rent_settled_until' => 'none', 'deposit_settled' => '0'])->assertOk()
            ->assertJsonPath('data.settlement.rent_settled_until', null)
            ->assertJsonPath('data.settlement.deposit_settled', false);

        $this->assertSame(7, $bail->payments()->where('payment_type', LeasePaymentType::Rent->value)->whereDate('due_date', '<=', '2026-12-10')->count());
        $this->assertSame(1, $bail->payments()->where('payment_type', LeasePaymentType::Deposit->value)->count());
        $this->assertSame(200000.0, (float) $bail->payments()->where('payment_type', LeasePaymentType::Rent->value)->min('amount'));
    }

    public function test_un_bail_deja_commence_ne_s_active_pas_sans_reponse(): void
    {
        $bail = $this->bail();

        $this->activer($bail)->assertUnprocessable()->assertJsonValidationErrors(['rent_settled_until', 'deposit_settled']);
        $this->postJson("/api/leases/{$bail->id}/signature-request")->assertUnprocessable()->assertJsonValidationErrors(['rent_settled_until', 'deposit_settled']);
        $this->assertSame(LeaseStatus::Draft, $bail->fresh()->status);
        $this->getJson("/api/leases/{$bail->id}")->assertOk()->assertJsonPath('data.settlement_question', [
            'months' => ['from' => '2026-06', 'to' => '2027-05'], 'deposit' => true, 'declared' => false,
        ]);
    }

    public function test_un_bail_qui_commence_aujourd_hui_ou_plus_tard_ne_demande_rien(): void
    {
        foreach (['2026-12-10', '2026-12-20'] as $debut) {
            $bail = $this->bail(['start_date' => $debut, 'end_date' => null]);
            $this->getJson("/api/leases/{$bail->id}")->assertOk()->assertJsonPath('data.settlement_question', null);
            // Une réponse envoyée quand même ne compte pas.
            $this->activer($bail, ['rent_settled_until' => '2027-03', 'deposit_settled' => '1'])->assertOk();
            $this->assertNull($bail->fresh()->settlement_declared_at);
            $this->assertCount(12, $this->loyers($bail));
            $this->assertSame(1, $bail->payments()->where('payment_type', LeasePaymentType::Deposit->value)->count());
        }
    }

    public function test_un_mois_hors_du_bail_est_refuse(): void
    {
        $bail = $this->bail(['end_date' => '2027-01-31']);

        foreach (['2026-05', '2027-02', '2026-13', 'novembre'] as $mois) {
            $this->activer($bail, ['rent_settled_until' => $mois, 'deposit_settled' => '1'])->assertUnprocessable()->assertJsonValidationErrors(['rent_settled_until']);
        }
    }

    public function test_un_renouvellement_ne_demande_pas_la_caution(): void
    {
        $parent = $this->bail(['status' => LeaseStatus::Expired, 'start_date' => '2025-06-01', 'end_date' => '2026-05-31']);
        $enfant = $this->bail(['status' => LeaseStatus::PendingSignature, 'renewed_from_lease_id' => $parent->id, 'property_id' => $parent->property_id]);

        $this->activer($enfant)->assertUnprocessable()->assertJsonValidationErrors(['rent_settled_until'])->assertJsonMissingValidationErrors(['deposit_settled']);
    }

    public function test_un_trimestre_entame_ne_doit_que_ses_mois_restants(): void
    {
        $bail = $this->bail(['payment_frequency' => PaymentFrequency::Quarterly]);

        $this->activer($bail, ['rent_settled_until' => '2026-10', 'deposit_settled' => '1'])->assertOk();

        $premiere = $bail->payments()->where('payment_type', LeasePaymentType::Rent->value)->orderBy('due_date')->first();
        $this->assertSame(['2026-11-05', '2026-11-01', '2026-11-30', 200000.0], [
            $premiere->due_date->toDateString(), $premiere->period_start->toDateString(), $premiere->period_end->toDateString(), (float) $premiere->amount,
        ]);
    }

    public function test_un_bail_entierement_regle_n_offre_pas_de_generer_l_echeancier(): void
    {
        $bail = $this->bail(['end_date' => '2027-01-31']);

        $this->activer($bail, ['rent_settled_until' => '2027-01', 'deposit_settled' => '0'])->assertOk()
            ->assertJsonPath('data.abilities.generate_schedule', false);

        $this->assertSame([], $this->loyers($bail));
        $this->assertSame(1, $bail->payments()->count(), 'La caution non versée reste due.');
    }

    /** P324.06 — « arriéré de deux mois à l'ancien loyer → deux échéances à ce montant, les suivantes au loyer actuel ». */
    public function test_l_arriere_s_ecrit_au_loyer_d_alors(): void
    {
        $bail = $this->bail();

        $this->activer($bail, ['rent_settled_until' => '2026-09', 'deposit_settled' => '1', 'arrears_rent' => '150000'])->assertOk();

        $montants = $bail->payments()->where('payment_type', LeasePaymentType::Rent->value)->orderBy('due_date')->pluck('amount', 'due_date')
            ->mapWithKeys(fn ($m, $d) => [substr((string) $d, 0, 7) => (float) $m])->all();
        $this->assertSame(['2026-10' => 150000.0, '2026-11' => 150000.0, '2026-12' => 200000.0, '2027-01' => 200000.0], array_slice($montants, 0, 4));
    }

    public function test_sans_loyer_d_alors_l_arriere_reste_au_loyer_du_bail_et_un_loyer_nul_est_refuse(): void
    {
        $bail = $this->bail();
        $this->activer($bail, ['rent_settled_until' => '2026-09', 'deposit_settled' => '1', 'arrears_rent' => '0'])->assertUnprocessable()->assertJsonValidationErrors(['arrears_rent']);

        $this->activer($bail, ['rent_settled_until' => '2026-09', 'deposit_settled' => '1'])->assertOk();
        $this->assertSame(200000.0, (float) $bail->payments()->where('payment_type', LeasePaymentType::Rent->value)->min('amount'));
    }

    public function test_la_caution_declaree_est_detenue_et_se_restitue_sans_compter_comme_encaissement(): void
    {
        $bail = $this->bail();
        $rapport = app(AgingBalanceService::class);
        $this->activer($bail, ['rent_settled_until' => '2026-11', 'deposit_settled' => '1'])->assertOk();
        $bail->refresh();

        $this->assertSame(400000.0, $bail->collectedDeposit());
        $this->assertSame(400000.0, (float) $bail->deposit_remaining);
        $this->assertSame(400000.0, (float) Lease::query()->whereKey($bail->id)->selectRaw(DepositRemaining::sql().' AS reste')->value('reste'));
        $detenues = $rapport->depositsHeld($this->agence);
        $this->assertSame(400000.0, $detenues['total']);
        $this->assertSame([[$this->bailleur->id, 400000.0]], array_map(fn (array $l) => [$l['landlord_id'], $l['amount']], $detenues['by_landlord']));
        $this->assertSame(['XOF' => 400000.0], app(PortfolioMetrics::class)->depositsHeldByCurrency(PortfolioScope::agency($this->agence->id)));
        $this->assertSame([400000.0], array_column(app(ExportDataService::class)->deposits($this->agencyAdmin($this->agence))['rows'], 'held'));
        $this->assertSame(0, $bail->payments()->where('status', PaymentStatus::Paid->value)->count());

        $bail->update(['status' => LeaseStatus::Terminated, 'terminated_at' => now()]);
        $this->assertTrue(app(GestesDuBail::class)->peutRestituerLaCaution($this->bailleur, $bail->fresh()));
        $enfant = $this->bail(['renewed_from_lease_id' => $bail->id]);
        $this->assertSame(400000.0, $enfant->collectedDeposit(), 'La caution suit la chaîne des renouvellements.');
    }

    public function test_une_caution_declaree_a_l_envoi_n_est_detenue_qu_apres_l_activation(): void
    {
        $bail = $this->bail();
        $this->postJson("/api/leases/{$bail->id}/signature-request", ['rent_settled_until' => '2026-11', 'deposit_settled' => true])->assertOk();

        $this->assertSame(0.0, $bail->fresh()->collectedDeposit());
        $this->assertSame(0.0, app(AgingBalanceService::class)->depositsHeld($this->agence)['total']);

        app(LeaseService::class)->completeActivation($bail->fresh());
        $this->assertSame(400000.0, $bail->fresh()->collectedDeposit());
        $this->assertSame('2026-12', $this->loyers($bail)[0]);
    }

    public function test_un_renvoi_en_signature_garde_la_reponse_deja_donnee(): void
    {
        $bail = $this->bail();
        $this->postJson("/api/leases/{$bail->id}/signature-request", ['rent_settled_until' => '2026-11', 'deposit_settled' => true])->assertOk()
            ->assertJsonPath('data.settlement_question.declared', true);
        $empreinte = $bail->fresh()->contract_sha256;

        $this->postJson("/api/leases/{$bail->id}/signature-request")->assertOk();

        $this->assertSame('2026-11-01', $bail->fresh()->rent_settled_until->toDateString());
        $this->assertTrue($bail->fresh()->deposit_settled);
        $this->assertSame($empreinte, $bail->fresh()->contract_sha256);
    }

    /** P324.03 — rien à reverser pour ces mois, dans les trois lectures. */
    public function test_les_mois_declares_regles_ne_sont_pas_a_reverser(): void
    {
        $bail = $this->bail();
        $this->activer($bail, ['rent_settled_until' => '2026-11', 'deposit_settled' => '1'])->assertOk();

        $profil = OwnerProfile::query()->where('user_id', $this->bailleur->id)->where('agency_id', $this->agence->id)->sole();
        $inventaire = app(OwnerDeparture::class)->inventory($profil)['blocking'];
        $this->assertSame([0, 0], [$inventaire['positive_balance'], $inventaire['unpaid_out_pieces']]);
        $this->assertSame(0.0, (float) app(OwnerStatementService::class)->balance($this->agence, $this->bailleur)['remaining_to_pay']);

        $admin = $this->agencyAdmin($this->agence);
        $preparation = app(PayoutPreparationService::class)->prepare($admin, $this->bailleur, Carbon::parse('2026-01-01'), Carbon::parse('2026-12-31'), $this->agence->id);
        $this->assertSame([[], 0.0], [$preparation['lines']['lease_payments'], (float) $preparation['totals']['net']]);
    }

    /** P324.04 — sept mois déclarés réglés, aucun avis de loyer à personne. */
    public function test_la_declaration_n_envoie_aucun_avis_de_loyer(): void
    {
        $bail = $this->bail();
        $this->activer($bail, ['rent_settled_until' => '2026-12', 'deposit_settled' => '1'])->assertOk();

        Notification::assertNothingSentTo($this->bailleur);
        Notification::assertSentToTimes($this->locataire, TenantWelcomeNotification::class, 1);
        $this->assertDatabaseMissing('app_notifications', ['user_id' => $this->locataire->id]);
        $this->assertDatabaseMissing('app_notifications', ['user_id' => $this->bailleur->id]);
    }
}
