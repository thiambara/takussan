<?php

namespace Tests\Feature\Visits;

use App\Exceptions\ApiError;
use App\Models\Enums\PropertyStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Visit\GestesDeLaVisite;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\FabriqueDemandesEtVisites;

/**
 * TCK-3855 (P327.06) — « Proposer un autre créneau » n'est offert que si son lecteur peut lire des créneaux :
 * `GET /api/property-visits/{visit}/slots`, au demandeur d'une visite vivante, quel que soit l'état public du bien ;
 * sur un bien vendu ou archivé, ni créneaux, ni report, et l'annulation reste.
 */
class CreneauxDeLaVisiteTest extends ApiTestCase
{
    use FabriqueDemandesEtVisites;
    use RefreshDatabase;

    private Property $bien;

    private User $visiteur;

    private PropertyVisit $visite;

    private string $jour;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $agence = $this->agence();
        $this->bien = $this->bienDe($agence);
        $this->visiteur = $this->client();
        $this->visite = PropertyVisit::factory()->create([
            'property_id' => $this->bien->id, 'visitor_id' => $this->visiteur->id, 'customer_id' => null,
            'agent_id' => $this->personnel($agence)->id, 'status' => VisitStatus::Confirmed,
            'scheduled_at' => $this->creneau(), 'duration_minutes' => 30, 'preferred_window' => null,
        ]);
        $this->jour = CarbonImmutable::parse($this->creneau())->format('Y-m-d');
        Sanctum::actingAs($this->visiteur);
    }

    private function lire(?string $jour = null)
    {
        return $this->getJson("/api/property-visits/{$this->visite->id}/slots?date=".($jour ?? $this->jour));
    }

    /** @return array<string, array{0: PropertyStatus}> */
    public static function statuts(): array
    {
        return array_column(array_map(fn (PropertyStatus $s): array => [$s->value, [$s]], PropertyStatus::cases()), 1, 0);
    }

    /** La fiche, la liste et l'écriture suivent le même verdict que la lecture des créneaux. */
    #[DataProvider('statuts')]
    public function test_proposer_implique_des_creneaux_lisibles(PropertyStatus $statut): void
    {
        Property::query()->whereKey($this->bien->id)->update(['status' => $statut->value]);
        $ferme = in_array($statut, [PropertyStatus::Sold, PropertyStatus::Archived], true);

        $fiche = $this->getJson("/api/property-visits/{$this->visite->id}")->assertOk()
            ->assertJsonPath('data.abilities.propose', ! $ferme)
            ->assertJsonPath('data.abilities.cancel', true)
            ->assertJsonPath('data.property_no_longer_available', $ferme);
        $liste = $this->getJson('/api/property-visits?fields[property_visits]=id,abilities')->assertOk()->json('data.0');
        $this->assertSame(['cancel' => true, 'propose' => $fiche->json('data.abilities.propose')], $liste['abilities']);
        $this->assertArrayNotHasKey('property_no_longer_available', $this->getJson('/api/property-visits')->assertOk()->json('data.0'));

        $autre = $this->creneau(jours: 3, heure: 15);
        if ($ferme) {
            $this->lire()->assertUnprocessable()->assertJsonPath('code', 'visit.property_closed');
            $this->postJson("/api/property-visits/{$this->visite->id}/reschedule", ['scheduled_at' => $autre])
                ->assertUnprocessable()->assertJsonPath('code', 'visit.property_closed');
            $this->assertSame(VisitStatus::Confirmed, $this->visite->fresh()->status);
            $this->postJson("/api/property-visits/{$this->visite->id}/cancel", ['reason' => 'Le bien est parti'])->assertOk();

            return;
        }
        $this->lire()->assertOk()->assertJsonCount(20, 'data.slots');
        $this->postJson("/api/property-visits/{$this->visite->id}/reschedule", ['scheduled_at' => $autre])->assertOk();
    }

    /** La forme et le contenu de la route publique, rien de plus. */
    public function test_les_creneaux_sont_ceux_de_la_route_publique(): void
    {
        $publics = $this->getJson("/api/public/properties/{$this->bien->slug}/visit-slots?date={$this->jour}")->assertOk()->json();

        $this->assertSame($publics, $this->lire()->assertOk()->json());
        $this->assertFalse(collect($publics['data']['slots'])->firstWhere('label', '10:00')['available']);
    }

    public function test_seul_le_demandeur_lit_les_creneaux_de_sa_visite(): void
    {
        $compteDeLaFiche = $this->client();
        $this->visite->update(['visitor_id' => null, 'customer_id' => $this->ficheClient($this->bien->agency, $compteDeLaFiche)->id]);

        foreach ([$this->visiteur, $this->client(), $this->personnel($this->bien->agency), $this->personnel($this->agence())] as $tiers) {
            Sanctum::actingAs($tiers);
            $this->lire()->assertForbidden();
            // Le refus ne dépend pas de l'état du bien ni de la date.
            $this->lire('hier')->assertForbidden();
        }
        Sanctum::actingAs($compteDeLaFiche);
        $this->lire()->assertOk();
    }

    public function test_sans_compte_la_route_est_fermee(): void
    {
        $this->app['auth']->forgetGuards();

        $this->lire()->assertUnauthorized();
    }

    public function test_une_visite_close_ne_rend_aucun_creneau(): void
    {
        foreach ([VisitStatus::Completed, VisitStatus::Cancelled, VisitStatus::NoShow] as $statut) {
            $this->visite->update(['status' => $statut]);
            $this->lire()->assertUnprocessable()->assertJsonPath('code', 'visit.reschedule_inactive');
        }
    }

    public function test_la_fenetre_est_celle_de_la_route_publique(): void
    {
        $this->lire(now()->subDay()->format('Y-m-d'))->assertUnprocessable()->assertJsonValidationErrors(['date']);
        $this->lire(now()->addDays(61)->format('Y-m-d'))->assertUnprocessable()->assertJsonValidationErrors(['date']);
        $this->lire(now()->addDays(60)->format('Y-m-d'))->assertOk();
    }

    /** Le bien vendu après la lecture de la visite : l'écriture le relit sous le verrou. */
    public function test_l_ecriture_rejuge_le_bien_sous_le_verrou(): void
    {
        $lue = PropertyVisit::query()->with('property')->findOrFail($this->visite->id);
        Property::query()->whereKey($this->bien->id)->update(['status' => PropertyStatus::Sold->value]);
        $this->assertTrue(GestesDeLaVisite::peutProposerUnCreneau($this->visiteur, $lue), 'la relation chargée date d’avant');

        try {
            app(GestesDeLaVisite::class)->proposerUnCreneau($this->visiteur, $lue, CarbonImmutable::parse($this->creneau(jours: 3)));
            $this->fail('Le report d’un bien vendu est passé.');
        } catch (ApiError $refus) {
            $this->assertSame('visit.property_closed', $refus->errorCode);
        }
        $this->assertSame(VisitStatus::Confirmed, $this->visite->fresh()->status);
    }
}
