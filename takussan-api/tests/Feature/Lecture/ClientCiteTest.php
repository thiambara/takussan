<?php

namespace Tests\Feature\Lecture;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Customer;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\Capability;
use App\Models\Enums\ContractType;
use App\Models\Enums\RentPeriod;
use App\Models\Lease;
use App\Models\Profiles\OwnerProfile;
use App\Models\Property;
use App\Models\PropertyVisit;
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
            'user_id' => $bailleur->id, 'agency_id' => $agence?->id, 'contract_type' => ContractType::Rent,
            'rent_period' => RentPeriod::Monthly, 'price' => 250_000,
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

    /** @return array<string, array{string}> */
    public static function objetsQuiPortentUnClient(): array
    {
        return ['une visite' => ['from_visit_id'], 'une candidature' => ['from_booking_id']];
    }

    /** L'objet du client, lu par l'agent ou non : seule la visite dont il est l'agent, et la réservation de l'agence. */
    private function objetDe(string $champ, Customer $client, Property $bien): int
    {
        return $champ === 'from_visit_id'
            ? PropertyVisit::factory()->create(['property_id' => $bien->id, 'customer_id' => $client->id])->id
            : Booking::factory()->create([
                'property_id' => $bien->id, 'agency_id' => $bien->agency_id, 'customer_id' => $client->id,
                'kind' => BookingKind::Application, 'status' => BookingStatus::Confirmed,
            ])->id;
    }

    /**
     * Les gestes qui nomment un client : la route et le corps.
     *
     * @param  array<string, int>  $source
     * @return array<string, array{string, array<string, mixed>}>
     */
    private function suites(Property $bien, int $client, array $source): array
    {
        $gestes = [
            'visite' => ['/api/property-visits', ['property_id' => $bien->id, 'customer_id' => $client, 'scheduled_at' => now()->addDays(3)->setTime(10, 0)->toIso8601String()]],
            'candidature' => ['/api/bookings', ['kind' => 'application', 'property_id' => $bien->id, 'customer_id' => $client, 'start_date' => now()->addMonth()->toDateString()]],
            'tâche' => ['/api/tasks', ['title' => 'Rappeler', 'taskable_type' => Customer::class, 'taskable_id' => $client]],
        ];

        return array_map(fn (array $geste): array => [$geste[0], $geste[1] + $source], $gestes);
    }

    /** TCK-3697 (P309.04) — sans `crm.view_all`, les suites d'un objet lu passent, et la fiche reste fermée. */
    #[DataProvider('objetsQuiPortentUnClient')]
    public function test_l_agent_enchaine_sur_le_client_de_l_objet_qu_il_lit(string $champ): void
    {
        $agence = Agency::factory()->create();
        $bien = $this->bienA($this->bailleurDe($agence), $agence);
        $client = Customer::factory()->create(['agency_id' => $agence->id, 'added_by_id' => $this->agencyAgent($agence)->id]);
        $source = [$champ => $this->objetDe($champ, $client, $bien)];
        Sanctum::actingAs($this->agentWithout($agence, Capability::CrmViewAll));

        foreach ($this->suites($bien, $client->id, $source) as $geste => [$route, $corps]) {
            $this->assertSame(201, $this->postJson($route, $corps)->getStatusCode(), $geste);
        }
        if ($champ === 'from_booking_id') {
            $this->postJson('/api/leases', $this->corpsDuBail($bien, $client->id, ['booking_id' => $source[$champ]]))->assertCreated();
        }
        $this->getJson("/api/customers/{$client->id}")->assertForbidden();
    }

    /** TCK-3697 — objet absent, non lu, d'un autre client ou d'une autre nature : le refus d'un client inconnu, au même corps. */
    #[DataProvider('objetsQuiPortentUnClient')]
    public function test_un_objet_non_lu_ou_d_un_autre_client_n_ouvre_rien(string $champ): void
    {
        [$agence, $autre] = Agency::factory()->count(2)->create()->all();
        $bien = $this->bienA($this->bailleurDe($agence), $agence);
        $collegue = $this->agencyAgent($agence);
        [$client, $tiers] = Customer::factory()->count(2)->create(['agency_id' => $agence->id, 'added_by_id' => $collegue->id])->all();
        $sources = [
            'aucun objet' => [],
            'objet inconnu' => [$champ => 999_999_999],
            'objet d\'une autre agence' => [$champ => $this->objetDe($champ, $client, $this->bienA($this->bailleurDe($autre), $autre))],
            'objet d\'un autre client' => [$champ => $this->objetDe($champ, $tiers, $bien)],
        ];
        if ($champ === 'from_booking_id') {
            $sources['un séjour'] = [$champ => Booking::factory()->create([
                'property_id' => $bien->id, 'agency_id' => $agence->id, 'customer_id' => $client->id, 'kind' => BookingKind::Stay,
            ])->id];
        }
        Sanctum::actingAs($this->agentWithout($agence, Capability::CrmViewAll));

        $attendus = ['visite' => 422, 'candidature' => 403, 'tâche' => 404];
        foreach ($sources as $cas => $source) {
            $inconnus = $this->suites($bien, 999_999_999, $source);
            foreach ($this->suites($bien, $client->id, $source) as $geste => [$route, $corps]) {
                $refus = $this->postJson($route, $corps);
                $this->assertSame($attendus[$geste], $refus->getStatusCode(), "{$geste} : {$cas}");
                $this->assertSame($this->postJson($route, $inconnus[$geste][1])->json(), $refus->json(), "{$geste} : {$cas}");
                $this->assertStringContainsString('you do not have access to it', (string) $refus->json('message'), $geste);
            }
        }
        $this->postJson('/api/leases', $this->corpsDuBail($bien, $client->id))
            ->assertForbidden()->assertJsonPath('code', 'lease.tenant_unavailable');
    }

    /** TCK-3697 — le bailleur lit la visite de son bien, mais n'écrit pas de tâche sur une fiche du CRM. */
    public function test_le_bailleur_n_ouvre_pas_de_tache_sur_le_client_de_sa_visite(): void
    {
        $agence = Agency::factory()->create();
        $bailleur = $this->bailleurDe($agence);
        $bien = $this->bienA($bailleur, $agence);
        $client = Customer::factory()->create(['agency_id' => $agence->id]);
        $visite = $this->objetDe('from_visit_id', $client, $bien);
        Sanctum::actingAs($bailleur);

        $this->getJson("/api/property-visits/{$visite}")->assertOk();
        $this->postJson('/api/tasks', $this->suites($bien, $client->id, ['from_visit_id' => $visite])['tâche'][1])->assertNotFound();
    }
}
