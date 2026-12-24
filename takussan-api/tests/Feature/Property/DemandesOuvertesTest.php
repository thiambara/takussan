<?php

namespace Tests\Feature\Property;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Enums\RentPeriod;
use App\Models\Enums\VisitStatus;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Property\DemandesOuvertes;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * TCK-3542 (P300.08, validé sur délégation) — `GET /api/properties/{id}/open-requests` : ce que CE lecteur peut clore au
 * moment de passer le bien « Loué » ou « Vendu ». Rien n'est clos par la lecture ni par le changement de statut.
 */
class DemandesOuvertesTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agence;

    private User $admin;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agence = Agency::factory()->create();
        $this->admin = $this->agencyAdmin($this->agence);
        $this->bien = Property::factory()->published()->create([
            'agency_id' => $this->agence->id, 'contract_type' => ContractType::Rent, 'rent_period' => RentPeriod::Monthly,
        ]);
    }

    private function demande(BookingKind $nature, BookingStatus $statut, string $prenom = 'Awa', ?Property $bien = null): Booking
    {
        return Booking::factory()->create([
            'property_id' => ($bien ?? $this->bien)->id, 'agency_id' => $this->agence->id, 'kind' => $nature, 'status' => $statut,
            'customer_id' => Customer::factory()->create(['agency_id' => $this->agence->id, 'first_name' => $prenom, 'last_name' => 'Ndiaye'])->id,
            'start_date' => now()->addDays(30)->toDateString(), 'end_date' => now()->addDays(60)->toDateString(),
        ]);
    }

    public function test_les_demandes_ouvertes_survivent_au_statut_et_se_closent_une_par_une(): void
    {
        $attente = $this->demande(BookingKind::Application, BookingStatus::Pending);
        $acceptee = $this->demande(BookingKind::Application, BookingStatus::Confirmed, 'Ibou');
        $offre = $this->demande(BookingKind::Offer, BookingStatus::Pending, 'Fatou');
        $this->demande(BookingKind::Application, BookingStatus::Rejected);
        $this->demande(BookingKind::Stay, BookingStatus::Pending);
        $this->demande(BookingKind::Application, BookingStatus::Pending, 'Moussa', Property::factory()->published()->create(['agency_id' => $this->agence->id]));
        $visite = PropertyVisit::factory()->create([
            'property_id' => $this->bien->id, 'agent_id' => $this->admin->id, 'status' => VisitStatus::Confirmed, 'scheduled_at' => now()->addDays(3),
        ]);

        $this->actingAsApi($this->admin)->putJson("/api/properties/{$this->bien->id}/status", ['status' => 'rented'])->assertOk();
        $lire = fn () => $this->getJson("/api/properties/{$this->bien->id}/open-requests")->assertOk()->json('data');

        $lu = $lire();
        $this->assertSame([
            ['id' => $attente->id, 'kind' => 'application', 'name' => 'Awa Ndiaye', 'status' => 'pending', 'gesture' => 'reject'],
            ['id' => $acceptee->id, 'kind' => 'application', 'name' => 'Ibou Ndiaye', 'status' => 'confirmed', 'gesture' => 'cancel'],
            ['id' => $offre->id, 'kind' => 'offer', 'name' => 'Fatou Ndiaye', 'status' => 'pending', 'gesture' => 'reject'],
        ], $lu['bookings']);
        $this->assertSame([$visite->id], array_column($lu['visits'], 'id'));

        // Qui ne peut ni refuser ni annuler ne reçoit pas la ligne.
        $this->assertSame([], app(DemandesOuvertes::class)->reservations($this->bien, User::factory()->create()));

        $this->postJson("/api/bookings/{$attente->id}/reject")->assertOk();
        $this->postJson("/api/bookings/{$acceptee->id}/cancel")->assertOk();
        $this->assertSame([$offre->id], array_column($lire()['bookings'], 'id'));
        $this->assertSame(BookingStatus::Pending, $offre->refresh()->status);
    }

    public function test_seul_qui_modifie_le_bien_les_lit(): void
    {
        $this->getJson("/api/properties/{$this->bien->id}/open-requests")->assertUnauthorized();
        $this->actingAsApi($this->agencyAgent(Agency::factory()->create()))
            ->getJson("/api/properties/{$this->bien->id}/open-requests")->assertForbidden();
    }
}
