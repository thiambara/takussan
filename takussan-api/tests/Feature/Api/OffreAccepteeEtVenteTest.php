<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\Currency;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Services\Pdf\DocumentPdfService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * TCK-4089 (angle 389) — une offre d'achat acceptée mène à son contrat de vente : il en reprend le prix convenu, et
 * l'offre de l'acheteur se termine quand le contrat part, nommée par lui ou non.
 */
class OffreAccepteeEtVenteTest extends TestCase
{
    use RefreshDatabase;

    private Agency $agence;

    private User $agent;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        Storage::fake(config('media-library.disk_name'));
        $this->mock(DocumentPdfService::class, fn ($mock) => $mock->shouldReceive('render')->andReturn('contrat'));

        $this->agence = Agency::factory()->create();
        $this->agent = User::factory()->withAgentProfile($this->agence)->create();
        $this->bien = Property::factory()->published()->create([
            'agency_id' => $this->agence->id, 'user_id' => User::factory()->withOwnerProfile($this->agence)->create()->id,
            'currency' => Currency::XOF, 'contract_type' => ContractType::Sale, 'price' => 50_000_000,
        ]);
        Sanctum::actingAs($this->agent);
    }

    /** @param  array<string, mixed>  $attributs */
    private function offre(Customer $client, BookingStatus $statut, array $attributs = []): Booking
    {
        return Booking::factory()->create($attributs + [
            'property_id' => $this->bien->id, 'agency_id' => $this->agence->id, 'customer_id' => $client->id,
            'kind' => BookingKind::Offer, 'status' => $statut, 'total_amount' => 46_000_000, 'currency' => Currency::XOF,
            'start_date' => null, 'end_date' => null,
        ]);
    }

    private function client(): Customer
    {
        return Customer::factory()->create(['agency_id' => $this->agence->id, 'user_id' => User::factory()->create()->id]);
    }

    /** @param  array<string, mixed>  $extra */
    private function contrat(Customer $client, array $extra = []): Lease
    {
        $id = $this->postJson('/api/leases', $extra + [
            'property_id' => $this->bien->id, 'tenant_id' => $client->id, 'type' => 'sale', 'start_date' => now()->toDateString(),
        ])->assertCreated()->json('data.id');

        return Lease::query()->findOrFail($id);
    }

    public function test_le_contrat_de_vente_reprend_le_prix_convenu_de_l_offre(): void
    {
        $client = $this->client();
        $offre = $this->offre($client, BookingStatus::Confirmed);

        $this->assertSame('46000000.00', (string) $this->contrat($client, ['booking_id' => $offre->id])->sale_price);
        $this->assertSame('45000000.00', (string) $this->contrat($client, ['booking_id' => $offre->id, 'sale_price' => 45_000_000])->sale_price);
    }

    public function test_une_offre_close_ne_mene_plus_au_contrat(): void
    {
        $client = $this->client();
        foreach ([BookingStatus::Cancelled, BookingStatus::Rejected, BookingStatus::Expired] as $statut) {
            $this->postJson('/api/leases', [
                'property_id' => $this->bien->id, 'tenant_id' => $client->id, 'type' => 'sale', 'start_date' => now()->toDateString(),
                'booking_id' => $this->offre($client, $statut)->id,
            ])->assertStatus(422)->assertJsonValidationErrors('booking_id');
        }
    }

    public function test_l_offre_de_l_acheteur_se_termine_avec_son_contrat_et_celle_d_un_autre_reste(): void
    {
        $client = $this->client();
        $sienne = $this->offre($client, BookingStatus::Confirmed);
        $dUnAutre = $this->offre($this->client(), BookingStatus::Pending);

        $vente = $this->contrat($client, ['sale_price' => 46_000_000]);
        $this->assertSame(BookingStatus::Confirmed, $sienne->refresh()->status, 'un brouillon ne ferme rien');
        $this->post("/api/leases/{$vente->id}/activate", ['contract' => UploadedFile::fake()->create('contrat.pdf', 20, 'application/pdf')], ['Accept' => 'application/json'])->assertOk();

        $this->assertSame(BookingStatus::Completed, $sienne->refresh()->status);
        $this->assertSame(BookingStatus::Pending, $dUnAutre->refresh()->status);
    }

    /** Un contrat de LOCATION du même client laisse son offre d'achat ouverte : elle ne parle pas de lui. */
    public function test_une_location_ne_termine_pas_l_offre_d_achat_du_locataire(): void
    {
        $client = $this->client();
        $offre = $this->offre($client, BookingStatus::Pending);

        $bail = $this->contrat($client, ['type' => 'residential_rent', 'monthly_rent' => 200_000, 'end_date' => now()->addYear()->toDateString()]);
        $this->post("/api/leases/{$bail->id}/activate", ['contract' => UploadedFile::fake()->create('contrat.pdf', 20, 'application/pdf')], ['Accept' => 'application/json'])->assertOk();

        $this->assertSame(BookingStatus::Pending, $offre->refresh()->status);
    }
}
