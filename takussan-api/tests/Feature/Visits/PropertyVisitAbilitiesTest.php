<?php

namespace Tests\Feature\Visits;

use App\Models\Agency;
use App\Models\Enums\AgencyStatus;
use App\Models\Enums\VisitStatus;
use App\Models\PropertyVisit;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Laravel\Sanctum\Sanctum;
use Tests\ApiTestCase;
use Tests\Support\FabriqueDemandesEtVisites;

/**
 * P152.04 — le détail d'une visite dit, par `abilities.manage`, si le lecteur peut la confirmer, la
 * clore, la déclarer manquée, la déplacer ou l'annuler au nom de ceux qui gèrent le bien
 * (`PropertyVisitPolicy::update` et `agitPourLeBien`). La fiche montait ces gestes au bailleur d'un
 * bien d'agence, que l'API refuse (403 `visit.staff_only`).
 */
class PropertyVisitAbilitiesTest extends ApiTestCase
{
    use FabriqueDemandesEtVisites;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
    }

    public function test_le_bailleur_d_un_bien_d_agence_ne_gere_pas_la_visite(): void
    {
        $agence = $this->agence();
        $this->personnel($agence, 'agency_admin');
        $bailleur = $this->bailleur($agence);
        $visite = PropertyVisit::factory()->create([
            'property_id' => $this->bienDe($agence, $bailleur)->id,
            'visitor_id' => $this->client()->id,
            'status' => VisitStatus::Scheduled,
            'scheduled_at' => $this->creneau(),
        ]);

        Sanctum::actingAs($bailleur);
        $this->getJson("/api/property-visits/{$visite->id}")->assertOk()
            ->assertJsonPath('data.abilities.manage', false);

        Sanctum::actingAs($this->personnel($agence));
        $this->getJson("/api/property-visits/{$visite->id}")->assertOk()
            ->assertJsonPath('data.abilities.manage', true);
    }

    public function test_le_proprietaire_d_un_bien_sans_agence_gere_la_visite(): void
    {
        $particulier = $this->client();
        $visiteur = $this->client();
        $visite = PropertyVisit::factory()->create([
            'property_id' => $this->bienDe(null, $particulier)->id,
            'visitor_id' => $visiteur->id,
            'status' => VisitStatus::Confirmed,
            'scheduled_at' => $this->creneau(),
        ]);

        Sanctum::actingAs($particulier);
        $this->getJson("/api/property-visits/{$visite->id}")->assertOk()
            ->assertJsonPath('data.abilities.manage', true);

        Sanctum::actingAs($visiteur);
        $this->getJson("/api/property-visits/{$visite->id}")->assertOk()
            ->assertJsonPath('data.abilities.manage', false);
    }

    /**
     * P257.12 (TCK-3135, ADR-0139 § 5) — « Mes visites » lit « Annuler » et « Proposer » dans la liste, au
     * verdict de la fiche, sans les colonnes dont il dépend et sans requête par ligne.
     */
    public function test_la_liste_sert_annuler_et_proposer_au_verdict_de_la_fiche(): void
    {
        $agence = $this->agence();
        [$bailleur, $agent, $visiteur, $clientDeLaFiche, $particulier] = [$this->bailleur($agence), $this->personnel($agence), $this->client(), $this->client(), $this->client()];
        $fiche = $this->ficheClient($agence, $clientDeLaFiche);
        $dAgence = $this->bienDe($agence, $bailleur);
        $sansAgence = $this->bienDe(null, $particulier);
        $supprime = $this->bienDe($agence, $bailleur);

        $visites = [];
        foreach ([VisitStatus::Scheduled, VisitStatus::Confirmed, VisitStatus::Completed, VisitStatus::Cancelled, VisitStatus::NoShow] as $i => $statut) {
            foreach ([
                ['property_id' => $dAgence->id, 'visitor_id' => $visiteur->id, 'agent_id' => $agent->id],
                ['property_id' => $dAgence->id, 'visitor_id' => null, 'customer_id' => $fiche->id],
                ['property_id' => $sansAgence->id, 'visitor_id' => $visiteur->id],
                ['property_id' => $supprime->id, 'visitor_id' => $visiteur->id, 'agent_id' => $agent->id],
            ] as $j => $attributs) {
                $visites[] = PropertyVisit::factory()->create($attributs + ['status' => $statut, 'scheduled_at' => Carbon::parse($this->creneau())->addDays($i)->addHours($j)]);
            }
        }
        $supprime->delete();

        $permis = 0;
        foreach ([$visiteur, $clientDeLaFiche, $agent, $bailleur, $particulier] as $n => $lecteur) {
            Sanctum::actingAs($lecteur);
            $liste = collect($this->getJson('/api/property-visits?fields[property_visits]=id,abilities&per_page=50')->assertOk()->json('data'))->pluck('abilities', 'id');
            $this->assertNotEmpty($liste);
            foreach ($visites as $visite) {
                if (! $liste->has($visite->id)) {
                    continue;
                }
                $detail = $this->getJson("/api/property-visits/{$visite->id}")->assertOk()->json('data.abilities');
                $this->assertSame(['cancel' => $detail['cancel'], 'propose' => $detail['propose']], $liste[$visite->id], "lecteur {$n}, visite {$visite->id}");
                $permis += (int) $detail['cancel'] + (int) $detail['propose'];
            }
        }
        $this->assertGreaterThan(0, $permis);
        $this->assertArrayNotHasKey('abilities', $this->getJson('/api/property-visits')->assertOk()->json('data.0'));
    }

    public function test_les_aptitudes_de_la_liste_ne_coutent_aucune_requete_par_ligne(): void
    {
        $agence = $this->agence();
        $visiteur = $this->client();
        $bien = $this->bienDe($agence, $this->bailleur($agence));
        foreach (range(1, 4) as $i) {
            PropertyVisit::factory()->create(['property_id' => $bien->id, 'visitor_id' => $visiteur->id, 'status' => VisitStatus::Confirmed, 'scheduled_at' => Carbon::parse($this->creneau())->addDays($i)]);
        }
        foreach ([$visiteur, $this->personnel($agence)] as $lecteur) {
            Sanctum::actingAs($lecteur);
            $requetes = function (string $champs): int {
                DB::flushQueryLog();
                DB::enableQueryLog();
                $this->getJson("/api/property-visits?fields[property_visits]={$champs}")->assertOk()->assertJsonCount(4, 'data');
                $n = count(DB::getQueryLog());
                DB::disableQueryLog();

                return $n;
            };
            $requetes('id,abilities');
            // TCK-3617 — une seule pour la page : les agences suspendues. Quatre visites, une requête.
            $sans = $requetes('id');
            $this->assertSame($sans + 1, $requetes('id,abilities'));
            // Et rien de plus par ligne quand une agence de la plateforme est suspendue.
            $ailleurs = Agency::factory()->create(['status' => AgencyStatus::Suspended]);
            $this->assertSame($sans + 1, $requetes('id,abilities'));
            $ailleurs->update(['status' => AgencyStatus::Active]);
        }
    }

    /** TCK-3325 (P273.08) — `update` dit la règle du module : l'agent parti et le bailleur d'un bien d'agence n'y ont plus droit. */
    public function test_la_policy_de_modification_suit_ceux_qui_agissent_pour_le_bien(): void
    {
        $agence = $this->agence();
        $parti = $this->client();
        $bailleur = $this->bailleur($agence);
        $agent = $this->personnel($agence);
        $duParti = PropertyVisit::factory()->create(['property_id' => $this->bienDe($agence, $parti)->id, 'agent_id' => $parti->id]);
        $duBailleur = PropertyVisit::factory()->create(['property_id' => $this->bienDe($agence, $bailleur)->id, 'agent_id' => $agent->id]);

        $this->assertFalse($parti->can('update', $duParti));
        $this->assertFalse($parti->can('confirm', $duParti));
        $this->assertFalse($bailleur->can('update', $duBailleur));
        foreach ([$duParti, $duBailleur] as $visite) {
            $this->assertTrue($agent->can('update', $visite));
            $this->assertTrue($agent->can('confirm', $visite));
        }

        // Le code du refus : le bailleur lit la visite, l'agent parti non.
        Sanctum::actingAs($bailleur);
        $this->patchJson("/api/property-visits/{$duBailleur->id}", ['notes' => 'x'])->assertForbidden()->assertJsonPath('code', 'visit.staff_only');
        Sanctum::actingAs($parti);
        $this->patchJson("/api/property-visits/{$duParti->id}", ['notes' => 'x'])->assertForbidden();
    }
}
