<?php

namespace Tests\Feature\Lease;

use App\Jobs\GenerateLeasePaymentSchedule;
use App\Models\Agency;
use App\Models\Customer;
use App\Models\Enums\ContractType;
use App\Models\Enums\LeasePaymentType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Services\Lease\BauxEnCours;
use App\Services\Lease\LeaseSignatureOtpService;
use App\Services\Pdf\DocumentPdfService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Support\ReleveSqlParTransaction;
use Tests\TestCase;

/**
 * ADR-0148, amendement du 2026-12-25 (P300.09, TCK-3610) — une seule vente `active` par bien ({@see BauxEnCours}), « Vendu »
 * proposé à sa signature sans rien changer seul, et aucune indemnité à son annulation.
 */
class UneSeuleVenteParBienTest extends TestCase
{
    use RefreshDatabase;
    use ReleveSqlParTransaction;

    /** ADR-0152 — la réponse qu'un bail déjà commencé exige, sans mois réglé ni caution versée. */
    private const RIEN_DE_REGLE = ['rent_settled_until' => 'none', 'deposit_settled' => '0'];

    private Agency $agence;

    private User $bailleur;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Bus::fake([GenerateLeasePaymentSchedule::class]);
        Storage::fake(config('media-library.disk_name'));
        $this->mock(DocumentPdfService::class, fn ($mock) => $mock->shouldReceive('render')->andReturn('contrat'));

        $this->agence = Agency::factory()->create();
        $this->bailleur = User::factory()->withOwnerProfile($this->agence)->create();
        $this->bien = Property::factory()->published()->create([
            'user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id, 'contract_type' => ContractType::Sale,
        ]);
        Sanctum::actingAs($this->bailleur);
    }

    /** @param  array<string, mixed>  $attributs */
    private function vente(array $attributs = []): Lease
    {
        return Lease::factory()->create($attributs + [
            'type' => LeaseType::Sale,
            'sale_price' => 45_000_000,
            'property_id' => $this->bien->id,
            'landlord_id' => $this->bailleur->id,
            'tenant_id' => Customer::factory()->create(['user_id' => User::factory()->create()->id])->id,
            'agency_id' => $this->agence->id,
            'start_date' => '2026-12-01',
            'end_date' => null,
        ]);
    }

    private function activer(Lease $vente): TestResponse
    {
        return $this->post("/api/leases/{$vente->id}/activate", ['contract' => UploadedFile::fake()->create('vente.pdf', 20, 'application/pdf'), ...self::RIEN_DE_REGLE], ['Accept' => 'application/json']);
    }

    private function geste(Lease $vente): bool
    {
        return $this->getJson("/api/leases/{$vente->id}")->assertOk()->json('data.abilities.mark_property_sold');
    }

    public function test_une_seconde_vente_est_refusee_puis_acceptee_quand_la_premiere_est_annulee_sans_indemnite(): void
    {
        // Un loyer et un terme : ce que `computePenalty()` facturerait à une location.
        $premiere = $this->vente(['monthly_rent' => 300_000, 'end_date' => now()->addYear()->toDateString(), 'early_termination_penalty_months' => 3]);
        $this->activer($premiere)->assertOk();
        // Les dates ne comptent pas : un bien ne se vend qu'une fois.
        $seconde = $this->vente(['start_date' => '2030-01-01']);

        $this->activer($seconde)->assertStatus(409)->assertJsonPath('code', 'lease.property_already_sold');
        $this->assertSame(LeaseStatus::Draft, $seconde->fresh()->status);
        $this->assertNull($seconde->fresh()->getFirstMedia('signed_contract'));

        $annulation = now()->addDays(30);
        $this->postJson("/api/leases/{$premiere->id}/early-termination", ['effective_date' => $annulation->toDateString(), 'reason' => 'Financement refusé'])->assertCreated();
        $this->travelTo($annulation);
        $this->postJson("/api/leases/{$premiere->id}/early-termination/confirm")->assertOk();

        $this->assertSame(LeaseStatus::Terminated, $premiere->fresh()->status);
        $this->assertSame(0, $premiere->payments()->where('payment_type', LeasePaymentType::Penalty->value)->count());
        $this->activer($seconde)->assertOk()->assertJsonPath('data.status', 'active');
    }

    /** La voie formelle annonce et écrit la même chose : zéro. */
    public function test_la_rupture_formelle_d_une_vente_ne_facture_aucune_indemnite(): void
    {
        $vente = $this->vente(['status' => LeaseStatus::Active, 'monthly_rent' => 300_000, 'end_date' => now()->addYear()->toDateString(), 'early_termination_penalty_months' => 3]);
        $this->assertSame(0, $this->getJson("/api/leases/{$vente->id}")->assertOk()->json('data.early_termination_penalty_months'));

        $this->postJson("/api/leases/{$vente->id}/early-termination", ['effective_date' => now()->addMonths(3)->toDateString()])->assertSuccessful();

        $this->assertSame(LeaseStatus::Terminating, $vente->fresh()->status);
        $this->assertSame(0.0, (float) $vente->fresh()->early_termination_penalty_amount);
        $this->assertNull($vente->fresh()->early_termination_invoice_id);
    }

    public function test_rien_ne_change_entre_une_vente_et_une_location_ni_entre_deux_biens(): void
    {
        $this->vente(['status' => LeaseStatus::Active]);

        $this->activer($this->vente(['type' => LeaseType::ResidentialRent, 'end_date' => '2027-11-30']))->assertOk();
        $autre = Property::factory()->create(['user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id]);
        $this->activer($this->vente(['property_id' => $autre->id]))->assertOk();
    }

    /** La seconde signature par code active aussi : même refus, le bien verrouillé AVANT le bail. */
    public function test_la_seconde_signature_par_code_est_refusee_sous_le_verrou_du_bien(): void
    {
        $vente = $this->vente();
        $acheteur = $vente->tenant->user;
        $this->postJson("/api/leases/{$vente->id}/signature-request", self::RIEN_DE_REGLE)->assertOk();
        $signer = function (User $qui, string $role) use ($vente): TestResponse {
            Sanctum::actingAs($qui);
            $code = app(LeaseSignatureOtpService::class)->issue($vente->fresh(), $qui, $role, 'mail', 'x');

            return $this->postJson("/api/leases/{$vente->id}/signature", ['role' => $role, 'code' => $code]);
        };
        $signer($acheteur, 'tenant')->assertOk();
        $this->vente(['status' => LeaseStatus::Active]);

        $releve = $this->releverSqlParTransaction();
        $signer($this->bailleur, 'landlord')->assertStatus(409)->assertJsonPath('code', 'lease.property_already_sold');

        $verrous = array_values(array_filter(array_map(
            fn (array $q): ?string => preg_match('/from "(properties|leases)" .*for update$/i', $q['sql'], $m) === 1 ? $m[1] : null,
            $releve->getArrayCopy(),
        )));
        $this->assertSame(['properties', 'leases'], array_slice($verrous, 0, 2));
    }

    /** Dès la création, on prévient : `leases/defaults` nomme la vente active du bien, jamais parmi les baux qui l'occupent. */
    public function test_les_defauts_nomment_la_vente_active(): void
    {
        $active = $this->vente(['status' => LeaseStatus::Active]);
        $this->vente();
        $this->vente(['status' => LeaseStatus::Terminated]);

        $this->getJson("/api/leases/defaults?property_id={$this->bien->id}")->assertOk()
            ->assertJsonPath('data.active_sales', [['id' => $active->id, 'reference_number' => $active->reference_number, 'start_date' => '2026-12-01']])
            ->assertJsonPath('data.ongoing_leases', []);
    }

    public function test_l_activation_propose_vendu_sans_rien_changer_seule(): void
    {
        $vente = $this->vente();
        $this->assertFalse($this->geste($vente), 'un brouillon ne vend rien');

        $this->activer($vente)->assertOk();
        $this->assertSame(PropertyStatus::Available, $this->bien->fresh()->status);
        $this->assertTrue($this->geste($vente));
        // Hors ligne aussi : le statut ferme les offres déjà reçues, pas seulement l'annonce.
        $this->bien->update(['visibility' => 'private']);
        $this->assertTrue($this->geste($vente));

        $this->putJson("/api/properties/{$this->bien->id}/status", ['status' => 'sold'])->assertOk();
        $this->assertFalse($this->geste($vente));
    }

    public function test_vendu_ne_se_propose_ni_pour_une_location_ni_sans_le_droit_sur_le_bien(): void
    {
        $this->assertFalse($this->geste($this->vente(['type' => LeaseType::ResidentialRent, 'status' => LeaseStatus::Active, 'end_date' => '2027-11-30'])));

        $vente = $this->vente(['status' => LeaseStatus::Active]);
        Sanctum::actingAs($vente->tenant->user);
        $this->assertFalse($this->geste($vente));
    }
}
