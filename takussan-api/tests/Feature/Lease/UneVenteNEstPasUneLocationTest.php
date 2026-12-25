<?php

namespace Tests\Feature\Lease;

use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\ContractType;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PaymentStatus;
use App\Models\Lease;
use App\Models\LeasePayment;
use App\Models\Property;
use App\Models\User;
use App\Services\Model\LeaseService;
use App\Services\Pdf\DocumentPdfService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * ADR-0151 — une vente n'est pas une location : ce qu'elle émet, dure, donne et compte. Chaque règle se joue sur une
 * vente ET sur une location témoin, que rien ne doit changer.
 */
class UneVenteNEstPasUneLocationTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agence;

    private User $bailleur;

    private User $client;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Storage::fake(config('media-library.disk_name'));
        $this->mock(DocumentPdfService::class, fn ($mock) => $mock->shouldReceive('render')->andReturn('contrat'));

        $this->agence = Agency::factory()->create();
        $this->bailleur = User::factory()->withOwnerProfile($this->agence)->create();
        $this->client = User::factory()->create();
        Sanctum::actingAs($this->bailleur);
    }

    private function bien(ContractType $contrat = ContractType::Sale): Property
    {
        return Property::factory()->published()->create([
            'user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id, 'contract_type' => $contrat,
        ]);
    }

    /** @param  array<string, mixed>  $attributs */
    private function vente(array $attributs = []): Lease
    {
        return Lease::factory()->create($attributs + [
            'type' => LeaseType::Sale,
            'sale_price' => 45_000_000,
            'monthly_rent' => null,
            'deposit_amount' => null,
            'property_id' => $attributs['property_id'] ?? $this->bien()->id,
            'landlord_id' => $this->bailleur->id,
            'tenant_id' => $this->fiche()->id,
            'agency_id' => $this->agence->id,
            'start_date' => now()->toDateString(),
            'end_date' => null,
        ]);
    }

    /** @param  array<string, mixed>  $attributs */
    private function location(array $attributs = []): Lease
    {
        return $this->vente($attributs + [
            'type' => LeaseType::ResidentialRent,
            'sale_price' => null,
            'monthly_rent' => 200_000,
            'property_id' => $attributs['property_id'] ?? $this->bien(ContractType::Rent)->id,
            'end_date' => now()->addYear()->toDateString(),
        ]);
    }

    /** La fiche du client dans l'agence : une par personne, comme en base. */
    private function fiche(?User $compte = null): Customer
    {
        $compte ??= $this->client;

        return Customer::query()->where('user_id', $compte->id)->first()
            ?? Customer::factory()->create(['user_id' => $compte->id, 'agency_id' => $this->agence->id]);
    }

    private function activer(Lease $contrat): TestResponse
    {
        return $this->post("/api/leases/{$contrat->id}/activate", ['contract' => UploadedFile::fake()->create('contrat.pdf', 20, 'application/pdf')], ['Accept' => 'application/json']);
    }

    /** @return array<string, int> le nombre d'échéances par type */
    private function echeances(Lease $contrat): array
    {
        return LeasePayment::query()->where('lease_id', $contrat->id)->toBase()
            ->selectRaw('payment_type, count(*) AS n')->groupBy('payment_type')->pluck('n', 'payment_type')
            ->map(fn ($n) => (int) $n)->all();
    }

    private function gestes(Lease $contrat, ?User $lecteur = null): array
    {
        Sanctum::actingAs($lecteur ?? $this->bailleur);
        $gestes = $this->getJson("/api/leases/{$contrat->id}")->assertOk()->json('data.abilities');
        Sanctum::actingAs($this->bailleur);

        return $gestes;
    }

    /* ─────────────── § 1 — l'échéancier (P326.01) ─────────────── */

    public function test_une_vente_activee_n_emet_que_son_acompte(): void
    {
        $sans = $this->vente();
        $this->activer($sans)->assertOk();
        $this->assertSame([], $this->echeances($sans));
        $this->assertFalse($this->gestes($sans)['generate_schedule'], 'rien à émettre');

        // Un loyer et des charges restés sur la ligne ne s'émettent pas davantage, avec ou sans fin.
        $avec = $this->vente(['deposit_amount' => 5_000_000, 'monthly_rent' => 300_000, 'monthly_charges' => 10_000, 'end_date' => now()->addMonths(2)->toDateString()]);
        $this->activer($avec)->assertOk();
        $this->assertSame(['deposit' => 1], $this->echeances($avec));
        $this->assertSame(5_000_000.0, (float) $avec->payments()->sole()->amount);

        $location = $this->location(['deposit_amount' => 400_000, 'end_date' => now()->addMonths(11)->toDateString()]);
        $this->activer($location)->assertOk();
        $this->assertSame(1, $this->echeances($location)['deposit']);
        $this->assertGreaterThanOrEqual(11, $this->echeances($location)['rent']);
    }

    /** L'acompte dont l'émission a échoué, ou annulé, se réémet à la main ; il ne se double pas. */
    public function test_l_emission_a_la_main_d_une_vente_n_ecrit_que_l_acompte_manquant(): void
    {
        $vente = $this->vente(['status' => LeaseStatus::Active, 'deposit_amount' => 5_000_000]);
        $this->assertTrue($this->gestes($vente)['generate_schedule']);

        $this->postJson("/api/leases/{$vente->id}/payments/generate-schedule")->assertOk()->assertJsonPath('data.payments_created', 1);
        $this->assertSame(['deposit' => 1], $this->echeances($vente));
        $this->assertFalse($this->gestes($vente)['generate_schedule']);
        $this->postJson("/api/leases/{$vente->id}/payments/generate-schedule")->assertStatus(422)->assertJsonPath('code', 'lease.schedule_exists');
        $this->assertSame(0, app(LeaseService::class)->generateScheduleIfMissing($vente));
    }

    public function test_la_migration_annule_les_loyers_a_zero_franc_encore_ouverts_des_ventes_et_eux_seuls(): void
    {
        $ligne = fn (Lease $contrat, LeasePaymentType $type, float $montant, PaymentStatus $statut) => LeasePayment::factory()->create([
            'lease_id' => $contrat->id, 'payer_id' => $contrat->tenant_id, 'payment_type' => $type, 'amount' => $montant, 'status' => $statut,
        ]);
        $vente = $this->vente(['status' => LeaseStatus::Active]);
        $location = $this->location(['status' => LeaseStatus::Active]);

        $annulees = [
            $ligne($vente, LeasePaymentType::Rent, 0, PaymentStatus::Pending),
            $ligne($vente, LeasePaymentType::Rent, 0, PaymentStatus::Late),
        ];
        $intactes = [
            [$ligne($vente, LeasePaymentType::Rent, 0, PaymentStatus::Paid), PaymentStatus::Paid],
            [$ligne($vente, LeasePaymentType::Rent, 300_000, PaymentStatus::Pending), PaymentStatus::Pending],
            [$ligne($vente, LeasePaymentType::Deposit, 0, PaymentStatus::Pending), PaymentStatus::Pending],
            [$ligne($location, LeasePaymentType::Rent, 0, PaymentStatus::Pending), PaymentStatus::Pending],
        ];

        $migration = require database_path('migrations/2026_12_25_377000_cancel_zero_rent_dues_of_sales.php');
        $migration->up();
        $migration->up();

        foreach ($annulees as $due) {
            $this->assertSame(PaymentStatus::Cancelled, $due->fresh()->status);
        }
        foreach ($intactes as [$due, $statut]) {
            $this->assertSame($statut, $due->fresh()->status);
        }
    }
}
