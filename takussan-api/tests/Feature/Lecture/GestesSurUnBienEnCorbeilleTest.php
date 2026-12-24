<?php

namespace Tests\Feature\Lecture;

use App\Models\Enums\InventoryStatus;
use App\Models\Enums\VisitStatus;
use App\Models\Inventory;
use App\Models\Property;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Policies\InventoryPolicy;
use App\Policies\PropertyVisitPolicy;
use App\Services\Visit\GestesDeLaVisite;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\ApiTestCase;

/**
 * ADR-0138, amendement du 2026-12-23 (P257.01) — supprimer un bien ne change pas QUI agit sur ses
 * visites et ses états des lieux : chaque geste rend, bien en corbeille, le verdict qu'il rend bien en
 * place. Les attendus « en place » sont écrits à la main, pour que deux erreurs égales ne passent pas.
 */
class GestesSurUnBienEnCorbeilleTest extends ApiTestCase
{
    use ActeursDeLecture;
    use RefreshDatabase;

    private const ACTEURS = [self::PARTI, self::AGENT, self::ADMIN, self::BAILLEUR];

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        $this->poserLesActeurs();
    }

    private function bien(bool $corbeille): Property
    {
        $bien = Property::factory()->create(['agency_id' => $this->a->id, 'user_id' => $this->acteur(self::BAILLEUR)->id]);
        if ($corbeille) {
            $bien->delete();
        }

        return $bien;
    }

    /** @param  array<string, mixed>  $attributs */
    private function visite(bool $corbeille, array $attributs = []): PropertyVisit
    {
        return PropertyVisit::factory()->create($attributs + [
            'property_id' => $this->bien($corbeille)->id,
            'agent_id' => $this->acteur(self::PARTI)->id,
            'customer_id' => null,
            'status' => VisitStatus::Confirmed,
            'scheduled_at' => now()->subHour(),
            'preferred_window' => null,
        ]);
    }

    private function etat(bool $corbeille): Inventory
    {
        return Inventory::factory()->create([
            'property_id' => $this->bien($corbeille)->id,
            'conducted_by' => $this->acteur(self::PARTI)->id,
            'status' => InventoryStatus::Draft,
        ]);
    }

    /** @return array<string, array{0: string, 1: string, 2: array<string, mixed>, 3: array<string, mixed>, 4: int}> */
    private function gestesDeLaVisite(): array
    {
        $agent = $this->acteur(self::AGENT)->id;

        // geste => [méthode, suffixe, corps, attributs de la visite, statut pour le personnel]
        return [
            'modifier' => ['PATCH', '', ['notes' => 'Sonner au 2'], [], 200],
            'déplacer' => ['PATCH', '', ['scheduled_at' => now()->addDays(3)->toIso8601String()], [], 200],
            'attribuer un agent' => ['PATCH', '', ['agent_id' => $agent], ['agent_id' => null], 200],
            'confirmer' => ['POST', '/confirm', [], ['status' => VisitStatus::Scheduled, 'scheduled_at' => now()->addDays(2)], 200],
            'clore' => ['POST', '/complete', [], [], 200],
            'absent' => ['POST', '/no-show', [], [], 200],
            'annuler' => ['POST', '/cancel', [], [], 200],
            'prendre en charge' => ['POST', '/claim', [], ['agent_id' => null], 200],
            'compte rendu' => ['POST', '/report', ['outcome' => 'interested'], ['status' => VisitStatus::Completed, 'completed_at' => now()], 201],
        ];
    }

    public function test_chaque_geste_de_visite_rend_le_verdict_du_bien_en_place(): void
    {
        foreach ($this->gestesDeLaVisite() as $geste => [$methode, $suffixe, $corps, $attributs, $permis]) {
            foreach (self::ACTEURS as $nom) {
                $attendu = in_array($nom, [self::AGENT, self::ADMIN], true) ? $permis : 403;
                foreach (['en place' => false, 'en corbeille' => true] as $etat => $corbeille) {
                    $visite = $this->visite($corbeille, $attributs);
                    $avant = $visite->fresh()->getAttributes();

                    $reponse = $this->actingAsApi($this->acteur($nom))->json($methode, "/api/property-visits/{$visite->id}{$suffixe}", $corps);

                    $this->assertSame($attendu, $reponse->getStatusCode(), "{$geste} / {$nom} / bien {$etat} : ".$reponse->getContent());
                    if ($attendu === 403) {
                        $this->assertSame($avant, $visite->fresh()->getAttributes(), "{$geste} / {$nom} / bien {$etat} : refusé, donc rien d'écrit");
                    }
                    $visite->forceDelete();
                }
            }
        }
    }

    public function test_les_aptitudes_de_la_visite_ne_changent_pas_avec_la_suppression(): void
    {
        foreach ([VisitStatus::Scheduled, VisitStatus::Confirmed] as $statut) {
            foreach ([self::AGENT, self::ADMIN, self::BAILLEUR] as $nom) {
                $lus = [];
                foreach ([false, true] as $corbeille) {
                    $visite = $this->visite($corbeille, ['status' => $statut, 'scheduled_at' => now()->addDay()]);
                    $lecture = $this->actingAsApi($this->acteur($nom))->getJson("/api/property-visits/{$visite->id}")->assertOk();
                    $lus[] = $lecture->json('data.abilities');
                    // La liste juge sur le contexte relu de la page : même verdict que la fiche.
                    $ligne = collect($this->actingAsApi($this->acteur($nom))
                        ->getJson('/api/property-visits?fields[property_visits]=id,can_confirm,abilities&per_page=100')->assertOk()->json('data'))
                        ->firstWhere('id', $visite->id);
                    $this->assertSame($lecture->json('data.abilities.confirm'), $ligne['can_confirm']);
                    $this->assertSame($lecture->json('data.abilities.cancel'), $ligne['abilities']['cancel']);
                    $visite->forceDelete();
                }
                $this->assertSame($lus[0], $lus[1], "{$statut->value} / {$nom}");
                $this->assertSame($nom !== self::BAILLEUR, $lus[1]['manage']);
            }
        }
    }

    /** TCK-3480 (P290.07) — l'avis « agent » : le personnel et le bailleur du bien, supprimé ou non ; l'agent parti, jamais. */
    public function test_l_avis_de_l_agence_suit_le_bien_en_corbeille(): void
    {
        $attendus = [self::PARTI => 403, self::AGENT => 200, self::ADMIN => 200, self::BAILLEUR => 200];

        foreach (['bien en place' => false, 'bien en corbeille' => true] as $etat => $corbeille) {
            foreach ($attendus as $acteur => $attendu) {
                $visite = $this->visite($corbeille, ['status' => VisitStatus::Completed, 'completed_at' => now()->subHour()]);
                $reponse = $this->actingAsApi($this->acteur($acteur))
                    ->postJson("/api/property-visits/{$visite->id}/feedback", ['role' => 'agent', 'rating' => 4]);

                $this->assertSame($attendu, $reponse->getStatusCode(), "{$etat}, {$acteur}");
                $this->assertSame($attendu === 200, isset($visite->fresh()->metadata['feedback_agent']), "{$etat}, {$acteur}");
            }
        }
    }

    public function test_l_attribution_en_lot_suit_le_bien_en_corbeille(): void
    {
        $visite = $this->visite(true);
        $corps = ['ids' => [$visite->id], 'agent_id' => $this->acteur(self::AGENT)->id];

        $this->actingAsApi($this->acteur(self::ADMIN))->postJson('/api/property-visits/bulk-assign', $corps)
            ->assertOk()->assertJsonPath('data.0.ok', true);
        $this->assertSame($this->acteur(self::AGENT)->id, $visite->fresh()->agent_id);
    }

    public function test_le_visiteur_d_un_bien_en_corbeille_est_prevenu_au_nom_du_bien(): void
    {
        $visiteur = User::factory()->create();
        $visite = $this->visite(true, ['visitor_id' => $visiteur->id]);
        $titre = Property::withTrashed()->findOrFail($visite->property_id)->title;

        $this->actingAsApi($this->acteur(self::ADMIN))->postJson("/api/property-visits/{$visite->id}/cancel")->assertOk();

        Notification::assertSentTo($visiteur, CodedNotification::class, fn (CodedNotification $n): bool => $n->params['property'] === $titre);
    }

    public function test_chaque_geste_d_etat_des_lieux_rend_le_verdict_du_bien_en_place(): void
    {
        $gestes = [
            'modifier' => ['PATCH', '', ['notes' => 'Compteur relevé']],
            'envoyer en signature' => ['POST', '/submit', []],
        ];
        foreach ($gestes as $geste => [$methode, $suffixe, $corps]) {
            foreach (self::ACTEURS as $nom) {
                foreach (['en place' => false, 'en corbeille' => true] as $etatDuBien => $corbeille) {
                    $etat = $this->etat($corbeille);
                    $avant = $etat->fresh()->getAttributes();

                    $reponse = $this->actingAsApi($this->acteur($nom))->json($methode, "/api/inventories/{$etat->id}{$suffixe}", $corps);

                    $this->assertSame($nom === self::PARTI ? 403 : 200, $reponse->getStatusCode(), "{$geste} / {$nom} / bien {$etatDuBien} : ".$reponse->getContent());
                    if ($nom === self::PARTI) {
                        $this->assertSame($avant, $etat->fresh()->getAttributes());
                    } else {
                        $this->assertTrue($this->actingAsApi($this->acteur($nom))->getJson("/api/inventories/{$etat->id}")->json('data.abilities.update'));
                    }
                }
            }
        }
    }

    public function test_un_bien_reellement_absent_vaut_refus(): void
    {
        $moi = $this->acteur(self::PARTI);
        // Sans ligne de bien : la colonne ne l'admet pas en base, la règle se juge sur le modèle.
        $visite = (new PropertyVisit)->forceFill(['agent_id' => $moi->id, 'status' => VisitStatus::Confirmed]);
        $etat = (new Inventory)->forceFill(['conducted_by' => $moi->id]);

        $this->assertFalse((new PropertyVisitPolicy)->update($moi, $visite));
        $this->assertFalse(PropertyVisitPolicy::agitPourLeBien($moi, $visite));
        $this->assertFalse(GestesDeLaVisite::peutClore($moi, $visite));
        $this->assertFalse((new InventoryPolicy)->update($moi, $etat));
    }
}
