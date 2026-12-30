<?php

namespace Tests\Feature\Lease;

use App\Jobs\GenerateLeasePaymentSchedule;
use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\LeaseStatus;
use App\Models\Enums\LeaseType;
use App\Models\Enums\PropertyStatus;
use App\Models\Lease;
use App\Models\Property;
use App\Models\User;
use App\Services\Model\LeaseService;
use App\Services\Pdf\DocumentPdfService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Bus;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Symfony\Component\HttpKernel\Exception\HttpException;
use Tests\TestCase;

/**
 * TCK-3783 (P327.09) — un bien archivé ne reçoit plus de contrat, un bien vendu plus de location : ni création, ni envoi en
 * signature, ni papier, ni activation d'un brouillon. Un contrat déjà en signature va à son terme, un renouvellement passe.
 */
class BailSurUnBienFermeTest extends TestCase
{
    use RefreshDatabase;

    private const CODE = 'lease.property_closed';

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
        $this->bien = Property::factory()->published()->create(['user_id' => $this->bailleur->id, 'agency_id' => $this->agence->id]);
        Sanctum::actingAs($this->bailleur);
    }

    /** @return array<string, array{PropertyStatus, LeaseType, bool}> le statut du bien, la nature du contrat, et s'il est refusé */
    public static function cas(): array
    {
        return [
            'location, bien archivé' => [PropertyStatus::Archived, LeaseType::ResidentialRent, true],
            'vente, bien archivé' => [PropertyStatus::Archived, LeaseType::Sale, true],
            'location, bien vendu' => [PropertyStatus::Sold, LeaseType::ResidentialRent, true],
            'vente, bien vendu' => [PropertyStatus::Sold, LeaseType::Sale, false],
            'location, bien indisponible' => [PropertyStatus::Unavailable, LeaseType::ResidentialRent, false],
        ];
    }

    private function fermer(PropertyStatus $statut): void
    {
        $this->bien->refresh()->update(['status' => $statut]);
    }

    /** @param  array<string, mixed>  $attributs */
    private function bail(LeaseType $type, array $attributs = []): Lease
    {
        return Lease::factory()->create($attributs + [
            'type' => $type, 'status' => LeaseStatus::Draft,
            'sale_price' => $type === LeaseType::Sale ? 45_000_000 : null,
            'property_id' => $this->bien->id, 'landlord_id' => $this->bailleur->id, 'agency_id' => $this->agence->id,
            'tenant_id' => $this->client()->id,
        ]);
    }

    private function client(): Customer
    {
        return Customer::factory()->create(['user_id' => User::factory()->create()->id, 'agency_id' => $this->agence->id, 'added_by_id' => $this->bailleur->id]);
    }

    private function envoyer(Lease $bail): TestResponse
    {
        return $this->postJson("/api/leases/{$bail->id}/signature-request");
    }

    private function signerSurPapier(Lease $bail): TestResponse
    {
        return $this->post("/api/leases/{$bail->id}/activate", ['contract' => UploadedFile::fake()->create('bail.pdf', 20, 'application/pdf')], ['Accept' => 'application/json']);
    }

    private function refus(TestResponse $reponse): void
    {
        $reponse->assertStatus(422)->assertJsonPath('code', self::CODE)->assertJsonPath('message', __('errors.lease.property_closed'));
    }

    /** @return array{bool, bool, bool, ?string} */
    private function droits(Lease $bail): array
    {
        $data = $this->getJson("/api/leases/{$bail->id}")->assertOk()->json('data');

        return [$data['abilities']['request_signature'], $data['can_request_signature'], $data['can_activate_on_paper'], $data['conclusion_refusal']];
    }

    #[DataProvider('cas')]
    public function test_la_creation_juge_l_etat_du_bien(PropertyStatus $statut, LeaseType $type, bool $refuse): void
    {
        $this->fermer($statut);
        // Le client d'une réservation du bien : celui que le bailleur peut nommer (`ClientCite`).
        $client = $this->client();
        Booking::factory()->create(['property_id' => $this->bien->id, 'agency_id' => $this->agence->id, 'customer_id' => $client->id, 'status' => BookingStatus::Pending]);

        $reponse = $this->postJson('/api/leases', [
            'property_id' => $this->bien->id, 'tenant_id' => $client->id, 'type' => $type->value, 'start_date' => now()->addMonth()->toDateString(),
            ...($type === LeaseType::Sale ? ['sale_price' => 45_000_000] : ['monthly_rent' => 300_000]),
        ]);

        $refuse ? $this->refus($reponse) : $reponse->assertCreated();
        $this->assertSame($refuse ? 0 : 1, Lease::query()->count());
    }

    #[DataProvider('cas')]
    public function test_un_brouillon_prepare_avant_ne_se_conclut_plus(PropertyStatus $statut, LeaseType $type, bool $refuse): void
    {
        $bail = $this->bail($type);
        $this->assertSame([true, true, true, null], $this->droits($bail));
        $this->fermer($statut);

        $this->assertSame($refuse ? [false, false, false, self::CODE] : [true, true, true, null], $this->droits($bail));

        if (! $refuse) {
            $this->envoyer($bail)->assertOk();
            $this->signerSurPapier($bail)->assertOk()->assertJsonPath('data.status', 'active');

            return;
        }

        $avant = $bail->fresh()->getAttributes();
        $this->refus($this->envoyer($bail));
        $this->refus($this->signerSurPapier($bail));
        try {
            app(LeaseService::class)->activate($bail->fresh());
            $this->fail('Le brouillon s’est activé.');
        } catch (HttpException $e) {
            $this->assertSame(422, $e->getStatusCode());
        }
        $this->assertSame($avant, $bail->fresh()->getAttributes());
        $this->assertNull($bail->fresh()->getFirstMedia('signed_contract'));

        // Le bien remis en ligne, le brouillon se conclut.
        $this->fermer(PropertyStatus::Available);
        $this->envoyer($bail)->assertOk();
    }

    /** Le bien archivé pendant le rendu du contrat, hors verrou : rejugé sous le verrou, rien n'est figé. */
    public function test_un_bien_archive_pendant_le_rendu_arrete_l_envoi(): void
    {
        $bail = $this->bail(LeaseType::ResidentialRent);
        $this->mock(DocumentPdfService::class, fn ($mock) => $mock->shouldReceive('render')->once()->andReturnUsing(function (): string {
            Property::query()->whereKey($this->bien->id)->update(['status' => PropertyStatus::Archived]);

            return 'contrat';
        }));

        $this->refus($this->envoyer($bail));
        $this->assertSame(LeaseStatus::Draft, $bail->fresh()->status);
    }

    public function test_un_contrat_deja_en_signature_va_a_son_terme(): void
    {
        $bail = $this->bail(LeaseType::ResidentialRent);
        $this->envoyer($bail)->assertOk();
        $this->fermer(PropertyStatus::Archived);

        $this->assertSame([true, true, true, null], $this->droits($bail));
        $this->signerSurPapier($bail)->assertOk()->assertJsonPath('data.status', 'active');
    }

    public function test_un_brouillon_de_renouvellement_se_conclut(): void
    {
        $origine = $this->bail(LeaseType::ResidentialRent, ['status' => LeaseStatus::Renewed, 'start_date' => now()->subYear(), 'end_date' => now()->subDay()]);
        $suite = $this->bail(LeaseType::ResidentialRent, ['renewed_from_lease_id' => $origine->id, 'tenant_id' => $origine->tenant_id, 'start_date' => now(), 'end_date' => now()->addYear()]);
        $this->fermer(PropertyStatus::Archived);

        $this->assertSame([true, true, true, null], $this->droits($suite));
        $this->envoyer($suite)->assertOk();
    }

    /** « Créer le bail » d'une candidature suit la même règle : le geste ne mène pas à un refus. */
    public function test_une_candidature_acceptee_ne_propose_plus_de_bail_sur_un_bien_ferme(): void
    {
        $this->bien->update(['contract_type' => ContractType::Rent]);
        $candidature = Booking::factory()->create([
            'property_id' => $this->bien->id, 'agency_id' => $this->agence->id, 'customer_id' => $this->client()->id,
            'kind' => BookingKind::Application, 'status' => BookingStatus::Confirmed,
        ]);
        $this->getJson("/api/bookings/{$candidature->id}")->assertOk()->assertJsonPath('data.abilities.create_lease', true);
        $this->fermer(PropertyStatus::Sold);
        $this->getJson("/api/bookings/{$candidature->id}")->assertOk()->assertJsonPath('data.abilities.create_lease', false);
    }
}
