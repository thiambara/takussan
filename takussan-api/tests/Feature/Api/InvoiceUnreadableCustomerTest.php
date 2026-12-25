<?php

namespace Tests\Feature\Api;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Capability;
use App\Models\Enums\LeaseStatus;
use App\Models\Invoice;
use App\Models\Lease;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Concerns\CreatesAgencyMembers;
use Tests\TestCase;

/**
 * TCK-3474 (P290.02 ; ADR-0031, amendement du 2026-12-24, point 1) — une facture imprime les coordonnées
 * du client : l'émetteur lit sa fiche, ou facture un bail ou une réservation de ce client qu'il lit.
 */
class InvoiceUnreadableCustomerTest extends TestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    private Agency $agency;

    private User $agent;

    private Customer $ficheDUnCollegue;

    protected function setUp(): void
    {
        parent::setUp();

        $this->agency = Agency::factory()->create();
        $this->agent = $this->agentWithout($this->agency, Capability::CrmViewAll);
        $this->ficheDUnCollegue = $this->ficheDe($this->agencyAgent($this->agency));
        Sanctum::actingAs($this->agent);
    }

    private function ficheDe(User $auteur): Customer
    {
        return Customer::factory()->create(['agency_id' => $this->agency->id, 'added_by_id' => $auteur->id]);
    }

    /** @param  array<string, mixed>  $objet */
    private function facturer(Customer $client, array $objet = []): TestResponse
    {
        return $this->postJson('/api/invoices', $objet + [
            'customer_id' => $client->id,
            'issue_date' => now()->toDateString(),
            'subtotal' => 100_000,
        ]);
    }

    /** @return array{invoiceable_type: string, invoiceable_id: int} */
    private function bailDe(Customer $client): array
    {
        $bail = Lease::factory()->create([
            'agency_id' => $this->agency->id, 'tenant_id' => $client->id, 'status' => LeaseStatus::Active,
        ]);

        return ['invoiceable_type' => 'lease', 'invoiceable_id' => $bail->id];
    }

    /** @return array{invoiceable_type: string, invoiceable_id: int} */
    private function reservationDe(Customer $client): array
    {
        $reservation = Booking::factory()->create([
            'agency_id' => $this->agency->id, 'customer_id' => $client->id, 'status' => BookingStatus::Confirmed,
        ]);

        return ['invoiceable_type' => 'booking', 'invoiceable_id' => $reservation->id];
    }

    public function test_la_fiche_d_un_collegue_ne_se_facture_pas(): void
    {
        $this->getJson("/api/customers/{$this->ficheDUnCollegue->id}")->assertForbidden();

        $this->facturer($this->ficheDUnCollegue)->assertForbidden();

        $this->assertSame(0, Invoice::query()->count());
    }

    public function test_sa_propre_fiche_se_facture(): void
    {
        $this->facturer($this->ficheDe($this->agent))->assertCreated();
    }

    public function test_un_bail_ou_une_reservation_lisible_de_ce_client_se_facture(): void
    {
        $this->facturer($this->ficheDUnCollegue, $this->bailDe($this->ficheDUnCollegue))->assertCreated();
        $this->facturer($this->ficheDUnCollegue, $this->reservationDe($this->ficheDUnCollegue))->assertCreated();
    }

    /** L'objet cité n'ouvre que son propre client, et seulement si l'émetteur le lit. */
    public function test_l_objet_d_un_autre_client_ou_illisible_n_ouvre_rien(): void
    {
        $autre = $this->ficheDe($this->agent);
        $bailAilleurs = Lease::factory()->create([
            'agency_id' => Agency::factory()->create()->id, 'tenant_id' => $this->ficheDUnCollegue->id, 'status' => LeaseStatus::Active,
        ]);

        foreach ([
            'bail d\'un autre client' => $this->bailDe($autre),
            'réservation d\'un autre client' => $this->reservationDe($autre),
            'bail illisible' => ['invoiceable_type' => 'lease', 'invoiceable_id' => $bailAilleurs->id],
            'bail inconnu' => ['invoiceable_type' => 'lease', 'invoiceable_id' => 999_999_999],
            'type inconnu' => ['invoiceable_type' => 'property', 'invoiceable_id' => 1],
        ] as $cas => $objet) {
            $this->assertSame(403, $this->facturer($this->ficheDUnCollegue, $objet)->getStatusCode(), $cas);
        }

        $this->assertSame(0, Invoice::query()->count());
    }

    /** TCK-3703 (P309.06) — un client inconnu rendait 422, un client illisible 403 : l'écart disait lequel existe. */
    public function test_un_client_inconnu_ou_supprime_recoit_la_reponse_d_un_client_illisible(): void
    {
        $inconnu = Customer::factory()->make()->forceFill(['id' => 999_999_999]);
        $supprime = $this->ficheDe($this->agent);
        $supprime->delete();

        $illisible = $this->facturer($this->ficheDUnCollegue)->assertForbidden();

        foreach (['inconnu' => $inconnu, 'supprimé' => $supprime] as $cas => $client) {
            $refus = $this->facturer($client);
            $this->assertSame([403, $illisible->json()], [$refus->getStatusCode(), $refus->json()], $cas);
        }

        $this->postJson('/api/invoices', ['customer_id' => 'abc', 'issue_date' => now()->toDateString(), 'subtotal' => 1])
            ->assertUnprocessable()->assertJsonValidationErrors(['customer_id']);
    }
}
