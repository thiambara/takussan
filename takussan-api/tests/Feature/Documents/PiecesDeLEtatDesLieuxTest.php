<?php

namespace Tests\Feature\Documents;

use App\Models\Document;
use App\Models\Inventory;
use App\Models\Property;
use App\Models\User;
use App\Policies\DocumentPolicy;
use App\Policies\InventoryPolicy;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Tests\ApiTestCase;
use Tests\Feature\Lecture\ActeursDeLecture;

/**
 * ADR-0138, amendement du 2026-12-23 (P257.02) — la pièce d'un état des lieux se lit par la règle de sa
 * fiche porteuse, et s'y joint par sa règle d'écriture, bien en corbeille compris.
 */
class PiecesDeLEtatDesLieuxTest extends ApiTestCase
{
    use ActeursDeLecture;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->poserLesActeurs();
    }

    private function etat(bool $corbeille): Inventory
    {
        $bien = Property::factory()->create(['agency_id' => $this->a->id, 'user_id' => $this->acteur(self::BAILLEUR)->id]);
        $etat = Inventory::factory()->create([
            'property_id' => $bien->id,
            'conducted_by' => $this->acteur(self::PARTI)->id,
            'tenant_id' => $this->ficheDuLocataire->id,
        ]);
        if ($corbeille) {
            $bien->delete();
        }

        return $etat;
    }

    private function piece(Inventory $etat, ?User $auteur = null): Document
    {
        return Document::factory()->create([
            'documentable_type' => Inventory::class,
            'documentable_id' => $etat->id,
            'uploaded_by' => ($auteur ?? User::factory()->create())->id,
        ]);
    }

    /** @return list<string> */
    private function lecteurs(): array
    {
        return [self::ADMIN, self::AGENT, self::BAILLEUR, self::LOCATAIRE];
    }

    public function test_qui_lit_la_fiche_lit_sa_piece_et_personne_d_autre(): void
    {
        foreach ([false, true] as $corbeille) {
            $etat = $this->etat($corbeille);
            $piece = $this->piece($etat);
            foreach (array_diff(array_keys($this->acteurs), [self::SUPER]) as $nom) {
                $acteur = $this->acteur($nom);
                $attendu = in_array($nom, $this->lecteurs(), true) ? 200 : 403;
                $libelle = $nom.($corbeille ? ' / bien en corbeille' : ' / bien en place');

                $this->assertSame($attendu, $this->actingAsApi($acteur)->getJson("/api/inventories/{$etat->id}")->getStatusCode(), "{$libelle} : la fiche");
                $this->assertSame($attendu, $this->actingAsApi($acteur)->getJson("/api/documents/{$piece->id}")->getStatusCode(), "{$libelle} : la pièce");
            }
        }
    }

    public function test_joindre_une_piece_suit_l_ecriture_de_la_fiche(): void
    {
        foreach ([false, true] as $corbeille) {
            $etat = $this->etat($corbeille);
            foreach (array_diff(array_keys($this->acteurs), [self::SUPER]) as $nom) {
                $permis = in_array($nom, [self::ADMIN, self::AGENT, self::BAILLEUR], true);
                $this->assertSame($permis, (new InventoryPolicy)->update($this->sousLeProfilActif($this->acteur($nom)), $etat->fresh()), $nom);

                $reponse = $this->actingAsApi($this->acteur($nom))->post('/api/documents', [
                    'documentable_type' => 'inventory',
                    'documentable_id' => $etat->id,
                    'name' => 'Relevé',
                    'type' => 'other',
                    'file' => UploadedFile::fake()->create('releve.pdf', 10, 'application/pdf'),
                ], ['Accept' => 'application/json']);

                $this->assertSame($permis ? 201 : 404, $reponse->getStatusCode(), $nom.' : '.$reponse->getContent());
            }
        }
    }

    public function test_l_agent_parti_perd_la_piece_qu_il_a_deposee_et_le_locataire_garde_la_sienne(): void
    {
        foreach ([false, true] as $corbeille) {
            $etat = $this->etat($corbeille);
            foreach ([self::PARTI => false, self::LOCATAIRE => true, self::BAILLEUR => true] as $nom => $garde) {
                $acteur = $this->acteur($nom);
                $piece = $this->piece($etat, $acteur);

                $this->assertSame($garde ? 200 : 403, $this->actingAsApi($acteur)->getJson("/api/documents/{$piece->id}")->getStatusCode(), $nom);
                // La forme SQL de la même règle : la liste de ses téléversements.
                $listes = DocumentPolicy::restreindreAuTeleverseur(Document::query(), $this->sousLeProfilActif($acteur))->pluck('id')->all();
                $this->assertSame($garde, in_array($piece->id, $listes, true), "{$nom} : la liste");
            }
        }
    }

    public function test_l_index_porte_l_agence_du_bien_en_corbeille_et_le_locataire(): void
    {
        foreach ([false, true] as $corbeille) {
            $faits = $this->piece($this->etat($corbeille))->fresh()->porteurPourLIndex();

            $this->assertSame($this->a->id, $faits['carrier_agency_id']);
            $this->assertSame($this->acteur(self::LOCATAIRE)->id, $faits['subject_user_id']);
        }
    }
}
