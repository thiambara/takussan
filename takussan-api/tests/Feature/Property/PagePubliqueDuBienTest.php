<?php

namespace Tests\Feature\Property;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Enums\VisitStatus;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Support\FabriqueDemandesEtVisites;
use Tests\TestCase;

/**
 * TCK-3781 (P327.07) — la fiche d'une visite et celle d'une réservation disent si la page publique du bien s'ouvre encore
 * (`property_has_public_page`), par la réponse même de cette page (`EtatPublicDuBien::pour()`). Jamais en liste.
 */
class PagePubliqueDuBienTest extends TestCase
{
    use FabriqueDemandesEtVisites, RefreshDatabase;

    private Agency $agence;

    private User $client;

    private Property $bien;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->agence = $this->agence();
        $this->client = $this->client();
        $this->bien = $this->bienDe($this->agence);
        $this->bien->update(['status' => PropertyStatus::Available, 'visibility' => PropertyVisibility::Public, 'published_at' => now()->subDay()]);
    }

    /** @return array<string, array{array<string, mixed>, bool}> */
    public static function etats(): array
    {
        return [
            'disponible' => [[], true],
            'vendu, encore annoncé' => [['status' => PropertyStatus::Sold], true],
            'indisponible' => [['status' => PropertyStatus::Unavailable], true],
            'archivé' => [['status' => PropertyStatus::Archived, 'visibility' => PropertyVisibility::Private], false],
            'privé' => [['visibility' => PropertyVisibility::Private], false],
            'jamais annoncé' => [['status' => PropertyStatus::Draft, 'published_at' => null], false],
        ];
    }

    /** @param  array<string, mixed>  $etat */
    #[DataProvider('etats')]
    public function test_les_deux_fiches_disent_si_la_page_publique_s_ouvre(array $etat, bool $ouverte): void
    {
        $visite = PropertyVisit::factory()->create([
            'property_id' => $this->bien->id, 'visitor_id' => $this->client->id, 'status' => VisitStatus::Scheduled, 'scheduled_at' => $this->creneau(),
        ]);
        $demande = Booking::factory()->create([
            'property_id' => $this->bien->id, 'agency_id' => $this->agence->id, 'customer_id' => $this->ficheClient($this->agence, $this->client)->id,
            'kind' => BookingKind::Application, 'status' => BookingStatus::Pending,
        ]);
        $this->bien->refresh()->update($etat);
        $slug = $this->bien->refresh()->slug;

        $this->getJson("/api/public/properties/{$slug}/status")->assertStatus($ouverte ? 200 : 404);

        Sanctum::actingAs($this->client);
        foreach (["/api/property-visits/{$visite->id}?include=property", "/api/bookings/{$demande->id}"] as $fiche) {
            $this->getJson($fiche)->assertOk()
                ->assertJsonPath('data.property_has_public_page', $ouverte)
                ->assertJsonPath('data.property.slug', $slug)
                ->assertJsonPath('data.property.title', $this->bien->title);
        }
        foreach (['/api/property-visits?include=property', '/api/bookings?include=property'] as $liste) {
            $lignes = $this->getJson($liste)->assertOk()->json('data');
            $this->assertCount(1, $lignes);
            $this->assertArrayNotHasKey('property_has_public_page', $lignes[0]);
        }
    }
}
