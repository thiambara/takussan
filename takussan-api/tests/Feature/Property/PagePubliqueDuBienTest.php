<?php

namespace Tests\Feature\Property;

use App\Models\Agency;
use App\Models\Booking;
use App\Models\Conversation;
use App\Models\Enums\BookingKind;
use App\Models\Enums\BookingStatus;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\PropertyVisibility;
use App\Models\Enums\VisitStatus;
use App\Models\Inventory;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\Review;
use App\Models\User;
use App\Services\Property\EtatPublicDuBien;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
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

    /**
     * TCK-4064 — chaque écran qui mène à la page publique sait si elle s'ouvre : fil, contexte, avis publiés, état des lieux, fiche.
     *
     * @param  array<string, mixed>  $etat
     */
    #[DataProvider('etats')]
    public function test_les_ecrans_qui_menent_a_la_page_publique_savent_si_elle_s_ouvre(array $etat, bool $ouverte): void
    {
        $agent = User::factory()->create();
        $this->materializeRoleProfile($agent, 'agent', $this->agence);
        $fil = Conversation::factory()->create(['property_id' => $this->bien->id, 'created_by' => $agent->id]);
        $fil->participants()->attach([$agent->id, $this->client->id], ['joined_at' => now()]);
        $etatDesLieux = Inventory::factory()->create(['property_id' => $this->bien->id, 'conducted_by' => $agent->id]);
        Review::factory()->create(['reviewable_type' => $this->bien->getMorphClass(), 'reviewable_id' => $this->bien->id, 'author_id' => $this->client->id]);
        $this->bien->refresh()->update($etat);

        Sanctum::actingAs($agent);
        $this->getJson('/api/conversations')->assertOk()->assertJsonPath('data.0.property.has_public_page', $ouverte);
        $this->getJson("/api/conversations/{$fil->id}")->assertOk()->assertJsonPath('data.property.has_public_page', $ouverte);
        $this->getJson("/api/conversations/{$fil->id}/context")->assertOk()->assertJsonPath('data.property.has_public_page', $ouverte);
        $this->getJson("/api/inventories/{$etatDesLieux->id}")->assertOk()->assertJsonPath('data.property.has_public_page', $ouverte);
        $this->getJson("/api/properties/{$this->bien->id}")->assertOk()->assertJsonPath('data.has_public_page', $ouverte);

        Sanctum::actingAs($this->client);
        $this->getJson('/api/reviews?filter[author_id]=me')->assertOk()->assertJsonPath('data.0.target.has_public_page', $ouverte);
    }

    /** TCK-4064 — une page de fils ne coûte qu'une requête de plus, quel que soit le nombre de biens. */
    public function test_marquer_une_page_de_biens_coute_une_requete(): void
    {
        $prive = $this->bienDe($this->agence);
        $prive->update(['visibility' => PropertyVisibility::Private]);

        DB::enableQueryLog();
        app(EtatPublicDuBien::class)->marquer([$this->bien, null, $prive]);

        $this->assertCount(1, DB::getQueryLog());
        $this->assertTrue($this->bien->publicPageFlag());
        $this->assertFalse($prive->publicPageFlag());
    }
}
