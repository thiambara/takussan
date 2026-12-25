<?php

namespace Tests\Feature\Lecture;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\ContractType;
use App\Models\Lease;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\User;
use App\Services\Lecture\ClientCite;
use App\Services\Model\CustomerService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Concerns\CreatesAgencyMembers;

/**
 * ADR-0031, amendement du 2026-12-25, point 1 — le client qu'un objet porte se cite dans la suite de cet objet par qui
 * lit l'objet, sans ouvrir sa fiche ({@see ClientCite}).
 */
class ClientCiteTest extends ApiTestCase
{
    use CreatesAgencyMembers;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    private function bailleurDe(Agency $agence): User
    {
        $bailleur = User::factory()->create();
        OwnerProfile::factory()->create(['user_id' => $bailleur->id, 'agency_id' => $agence->id]);

        return $bailleur;
    }

    private function bienA(User $bailleur, ?Agency $agence): Property
    {
        return Property::factory()->create([
            'user_id' => $bailleur->id, 'agency_id' => $agence?->id, 'contract_type' => ContractType::Rent, 'price' => 250_000,
        ]);
    }

    /** La candidature d'un compte, avec la fiche que lui donne le tunnel public. */
    private function candidature(Property $bien, BookingStatus $statut = BookingStatus::Confirmed): Booking
    {
        $candidat = User::factory()->create();

        return Booking::factory()->create([
            'property_id' => $bien->id,
            'agency_id' => $bien->agency_id,
            'customer_id' => app(CustomerService::class)->findOrCreateFromUser($candidat, $bien)->id,
            'created_by_id' => $candidat->id,
            'kind' => BookingKind::Application,
            'status' => $statut,
        ]);
    }

    /**
     * @param  array<string, mixed>  $plus
     * @return array<string, mixed>
     */
    private function corpsDuBail(Property $bien, int $locataire, array $plus = []): array
    {
        return $plus + [
            'property_id' => $bien->id, 'tenant_id' => $locataire, 'type' => 'residential_rent',
            'start_date' => now()->addMonth()->toDateString(), 'monthly_rent' => 250_000,
        ];
    }

    /** @return array<string, array{bool}> */
    public static function avecEtSansAgence(): array
    {
        return ['bien d\'agence' => [true], 'bien sans agence' => [false]];
    }

    /** TCK-3695 (P309.01) — le candidat accepté devient locataire par le bailleur : aperçu, puis bail. */
    #[DataProvider('avecEtSansAgence')]
    public function test_le_bailleur_cree_le_bail_du_candidat_qu_il_a_accepte(bool $avecAgence): void
    {
        $agence = $avecAgence ? Agency::factory()->create() : null;
        $bailleur = $agence !== null ? $this->bailleurDe($agence) : User::factory()->create();
        $bien = $this->bienA($bailleur, $agence);
        $candidature = $this->candidature($bien, BookingStatus::Pending);
        Sanctum::actingAs($bailleur);

        $this->postJson("/api/bookings/{$candidature->id}/confirm")->assertOk();
        $this->getJson("/api/bookings/{$candidature->id}")->assertOk()->assertJsonPath('data.abilities.create_lease', true);
        $corps = $this->corpsDuBail($bien, $candidature->customer_id, ['booking_id' => $candidature->id]);
        $this->postJson('/api/leases/contract-preview', $corps)->assertOk();
        $bail = $this->postJson('/api/leases', $corps)->assertCreated()->json('data.id');

        $this->assertDatabaseHas('leases', ['id' => $bail, 'tenant_id' => $candidature->customer_id, 'landlord_id' => $bailleur->id]);
        $this->getJson("/api/customers/{$candidature->customer_id}")->assertForbidden();
    }

    /** TCK-3695 — ni le client d'une réservation d'un autre bien, ni celui d'une réservation non lue, ni un autre que le sien. */
    public function test_une_reservation_n_ouvre_que_son_client_sur_son_bien(): void
    {
        $agence = Agency::factory()->create();
        $bailleur = $this->bailleurDe($agence);
        $bien = $this->bienA($bailleur, $agence);
        $candidature = $this->candidature($bien);
        $dUnAutreBailleur = $this->candidature($this->bienA($this->bailleurDe($agence), $agence));
        $deSonAutreBien = $this->candidature($this->bienA($bailleur, $agence));
        $inconnu = Customer::factory()->create(['agency_id' => $agence->id]);
        Sanctum::actingAs($bailleur);

        foreach ([
            'réservation d\'un autre bien, non lue' => [$dUnAutreBailleur->customer_id, $dUnAutreBailleur->id],
            'réservation lue, d\'un autre de ses biens' => [$deSonAutreBien->customer_id, $deSonAutreBien->id],
            'un autre client que celui de la réservation' => [$inconnu->id, $candidature->id],
            'une réservation inconnue' => [$inconnu->id, 999_999_999],
            'aucune réservation' => [$inconnu->id, null],
        ] as $cas => [$locataire, $reservation]) {
            $corps = $this->corpsDuBail($bien, $locataire, ['booking_id' => $reservation]);
            $this->assertSame(403, $this->postJson('/api/leases', $corps)->getStatusCode(), $cas);
            $this->assertSame(403, $this->postJson('/api/leases/contract-preview', $corps)->getStatusCode(), "aperçu : {$cas}");
        }

        $this->assertSame(0, Lease::query()->count());
    }
}
