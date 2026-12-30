<?php

namespace Tests\Feature\Messaging\Copilote;

use App\Models\AiSuggestion;
use App\Models\Commitment;
use App\Models\Message;
use App\Support\TempsReel\TempsReel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\Support\SceneDuCopilote;
use Tests\TestCase;

/**
 * TCK-2975 (ADR-0131 § 3) — `PUT /api/copilote/suggestions/{suggestion}/decision` : le demandeur seul, une seule
 * fois ; un collègue en 404 (AC4) ; une proposition purgée en 410 ; `edited` garde son différentiel ; aucune
 * décision n'écrit un message (AC3).
 */
final class CopiloteDecisionTest extends TestCase
{
    use RefreshDatabase, SceneDuCopilote;

    private AiSuggestion $suggestion;

    protected function setUp(): void
    {
        parent::setUp();
        $this->monterLaScene();
        $this->installerLeCopilote();
        $this->installerLesAutresSortes();
        TempsReel::fake();

        $this->ecrireUnMessage('Bonjour', $this->locataire);
        Sanctum::actingAs($this->auteur);
        $this->postJson('/api/conversations/'.$this->fil->id.'/copilote/brouillon', [])->assertStatus(202);
        $this->suggestion = AiSuggestion::query()->where('usage_key', 'fil.brouillon')->firstOrFail();
    }

    public function test_le_demandeur_accepte_une_seule_fois_sans_ecrire_de_message(): void
    {
        $avant = Message::query()->count();
        $engagements = Commitment::query()->count();

        $this->decider($this->auteur, ['decision' => 'accepted'])->assertOk()->assertJsonPath('data.decision', 'accepted');
        $this->decider($this->auteur, ['decision' => 'rejected'])->assertStatus(409)->assertJsonPath('code', 'copilote.deja_decidee');

        $this->assertSame($avant, Message::query()->count());
        $this->assertSame($engagements, Commitment::query()->count());
    }

    public function test_un_collegue_du_meme_fil_ou_un_etranger_recoit_404_et_rien_n_est_decide(): void
    {
        $this->decider($this->collegue, ['decision' => 'accepted'])->assertNotFound();
        $this->decider($this->locataire, ['decision' => 'accepted'])->assertNotFound();
        $this->decider($this->agentAilleurs, ['decision' => 'accepted'])->assertNotFound();

        $this->assertSame('pending', $this->suggestion->fresh()->decision->value);
    }

    public function test_edited_exige_final_et_garde_son_differentiel(): void
    {
        $this->decider($this->auteur, ['decision' => 'edited'])->assertStatus(422);

        $this->decider($this->auteur, ['decision' => 'edited', 'final' => ['texte' => 'Bonjour, à jeudi.']])->assertOk();

        $ligne = $this->suggestion->fresh();
        $this->assertSame('edited', $ligne->decision->value);
        $this->assertSame('Bonjour, à jeudi.', $ligne->final_value['texte']);
        $this->assertNotEmpty($ligne->correction_diff);
    }

    /** TCK-3165 (P261.11) — le différentiel ne porte que ce qu'une personne peut corriger : le texte, ni le ton ni les appuis. */
    public function test_le_differentiel_d_un_brouillon_ne_porte_que_le_texte(): void
    {
        $this->decider($this->auteur, ['decision' => 'edited', 'final' => ['texte' => 'Bonjour, à jeudi.']])->assertOk();

        $ligne = $this->suggestion->fresh();
        $this->assertSame(['texte' => 'Bonjour, à jeudi.'], $ligne->final_value);
        $this->assertEquals(['texte' => ['from' => 'Bonjour, nous revenons vers vous.', 'to' => 'Bonjour, à jeudi.']], $ligne->correction_diff);
    }

    public function test_final_n_accepte_que_les_cles_de_sa_sorte_et_une_taille_bornee(): void
    {
        $texte = ['texte' => 'Bonjour.'];
        $this->decider($this->auteur, ['decision' => 'edited', 'final' => $texte + ['inconnue' => str_repeat('a', 200_000)]])->assertStatus(422);
        $this->decider($this->auteur, ['decision' => 'edited', 'final' => $texte + ['title' => 'D\'une promesse']])->assertStatus(422);
        $this->decider($this->auteur, ['decision' => 'edited', 'final' => ['texte' => str_repeat('a', 5001)]])->assertStatus(422);
        $this->decider($this->auteur, ['decision' => 'edited', 'final' => ['texte' => ['a']]])->assertStatus(422);
        $this->assertSame('pending', $this->suggestion->fresh()->decision->value);

        $this->decider($this->auteur, ['decision' => 'edited', 'final' => ['texte' => str_repeat('a', 5000)]])->assertOk();
    }

    public function test_un_corps_mal_forme_ne_dit_pas_a_un_collegue_que_la_suggestion_existe(): void
    {
        $this->decider($this->collegue, ['decision' => 'edited', 'final' => ['inconnue' => 1]])->assertNotFound()
            ->assertJsonPath('code', 'copilote.suggestion_introuvable');
    }

    /** Un engagement noté depuis une promesse arrive aux noms de sa création ; il se compare à ceux de la proposition. */
    public function test_une_promesse_corrigee_se_compare_champ_a_champ_a_l_engagement(): void
    {
        $promesse = ['message_id' => 9, 'porteur_id' => (int) $this->locataire->id, 'libelle' => 'Repasser', 'echeance' => '2027-01-07T10:00:00+00:00'];
        $engagement = ['holder_id' => (int) $this->locataire->id, 'title' => 'Repasser', 'due_at' => '2027-01-07T10:00:00.000Z'];
        $poser = fn () => $this->suggestion->fresh()->forceFill([
            'usage_key' => 'fil.promesses', 'proposal' => $promesse, 'decision' => 'pending', 'final_value' => null, 'correction_diff' => null,
        ])->save();

        $poser();
        $this->decider($this->auteur, ['decision' => 'edited', 'final' => ['title' => 'Repasser jeudi'] + $engagement])->assertOk()->assertJsonPath('data.decision', 'edited');
        $this->assertEquals(['libelle' => ['from' => 'Repasser', 'to' => 'Repasser jeudi']], $this->suggestion->fresh()->correction_diff);

        $poser();
        $this->decider($this->auteur, ['decision' => 'edited', 'final' => $engagement + ['beneficiary_id' => (int) $this->bailleur->id]])->assertOk();
        $this->assertEquals(['beneficiaire_id' => ['from' => null, 'to' => (int) $this->bailleur->id]], $this->suggestion->fresh()->correction_diff);

        // Rien de corrigé : la promesse est acceptée telle quelle.
        $poser();
        $this->decider($this->auteur, ['decision' => 'edited', 'final' => $engagement])->assertOk()->assertJsonPath('data.decision', 'accepted');

        $poser();
        $this->decider($this->auteur, ['decision' => 'edited', 'final' => ['title' => str_repeat('a', 161)] + $engagement])->assertStatus(422);
        $this->decider($this->auteur, ['decision' => 'edited', 'final' => $engagement + ['source_message_id' => 9]])->assertStatus(422);
    }

    /** Un résumé ou une réponse se juge « Utile / Pas utile » (ADR-0131 § 5) : rien ne s'y corrige. */
    public function test_une_reponse_ne_se_corrige_pas(): void
    {
        $this->suggestion->forceFill(['usage_key' => 'fil.question'])->save();

        $this->decider($this->auteur, ['decision' => 'edited', 'final' => ['reponse' => 'Autre.']])->assertStatus(422);
        $this->decider($this->auteur, ['decision' => 'rejected'])->assertOk();
    }

    /** TCK-3165 — l'état rend l'avis déjà donné, pour que l'écran ne le redemande pas. */
    public function test_l_etat_rend_la_decision_deja_prise(): void
    {
        $lire = fn () => $this->etatDuCopilote($this->auteur)->assertOk()->json('data.sortes.brouillon');
        $this->assertNull($lire()['decision']);
        $this->assertArrayHasKey('decision', $lire());

        $this->decider($this->auteur, ['decision' => 'rejected'])->assertOk();
        $this->assertSame(['prete', 'rejected'], [$lire()['statut'], $lire()['decision']]);
    }

    public function test_une_proposition_purgee_ne_se_decide_plus(): void
    {
        $this->suggestion->forceFill(['proposal' => []])->save();

        $this->decider($this->auteur, ['decision' => 'accepted'])->assertStatus(410)->assertJsonPath('code', 'copilote.suggestion_purgee');
    }

    public function test_une_suggestion_hors_du_copilote_est_introuvable(): void
    {
        $this->suggestion->forceFill(['usage_key' => 'radar.extraction'])->save();

        $this->decider($this->auteur, ['decision' => 'accepted'])->assertNotFound();
    }

    /** @param  array<string, mixed>  $corps */
    private function decider($lecteur, array $corps): TestResponse
    {
        Sanctum::actingAs($lecteur);

        return $this->putJson('/api/copilote/suggestions/'.$this->suggestion->id.'/decision', $corps);
    }
}
