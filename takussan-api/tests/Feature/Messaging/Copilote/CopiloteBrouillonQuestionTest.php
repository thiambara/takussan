<?php

namespace Tests\Feature\Messaging\Copilote;

use App\Jobs\Copilote\DemanderAuCopilote;
use App\Models\AiCall;
use App\Models\AiSuggestion;
use App\Models\Commitment;
use App\Models\Conversation;
use App\Models\Message;
use App\Support\TempsReel\TempsReel;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\Support\SceneDuCopilote;
use Tests\TestCase;

/**
 * TCK-2975 (ADR-0131 §§ 2, 3) — « Demander au fil » et le brouillon d'une réponse, sur le faux modèle du SDK.
 * AC1 : une note d'équipe n'entre JAMAIS dans l'entrée d'un brouillon, et entre dans celle d'une question.
 * AC2 : une source ou un appui hors du fil est retiré avant écriture. AC3 : aucun message créé.
 */
final class CopiloteBrouillonQuestionTest extends TestCase
{
    use RefreshDatabase, SceneDuCopilote;

    protected function setUp(): void
    {
        parent::setUp();
        $this->monterLaScene();
        $this->installerLeCopilote();
        $this->installerLesAutresSortes();
        TempsReel::fake();
    }

    public function test_ac1_le_brouillon_ne_lit_jamais_une_note_d_equipe_la_question_si(): void
    {
        $this->ecrireUnMessage('Le plombier passe quand ?', $this->locataire);
        $this->ecrireUneNote('NOTE_SECRETE_DE_L_EQUIPE');
        $this->ecrireUnMessage('MESSAGE_PUBLIC_RECENT', $this->locataire);

        $this->demander('brouillon', [])->assertStatus(202);
        $this->assertCount(1, $this->entreesRecues);
        $this->assertStringContainsString('MESSAGE_PUBLIC_RECENT', $this->entreesRecues[0]);
        $this->assertStringNotContainsString('NOTE_SECRETE_DE_L_EQUIPE', $this->entreesRecues[0]);

        $this->demander('question', ['question' => 'Le plombier a-t-il confirmé ?'])->assertStatus(202);
        $this->assertCount(2, $this->entreesRecues);
        $this->assertStringContainsString('NOTE_SECRETE_DE_L_EQUIPE', $this->entreesRecues[1]);
        $this->assertStringContainsString('Le plombier a-t-il confirmé ?', $this->entreesRecues[1]);
    }

    public function test_ac2_une_source_hors_du_fil_ou_un_objet_illisible_est_retire_avant_ecriture(): void
    {
        $ici = $this->ecrireUnMessage('Il a confirmé jeudi.', $this->locataire);
        $ailleurs = Message::query()->create([
            'conversation_id' => $this->autreFil()->id, 'sender_id' => $this->locataire->id, 'type' => 'text',
            'visibility' => 'all', 'content' => 'Ailleurs',
        ]);
        $this->sortieDuModele = ['reponse' => 'Oui.', 'texte' => 'Bonjour.', 'sources' => $this->appuis($ici, $ailleurs), 'appuis' => $this->appuis($ici, $ailleurs)];

        $this->demander('question', ['question' => 'A-t-il confirmé ?'])->assertStatus(202);
        $this->demander('brouillon', ['ton' => 'court'])->assertStatus(202);

        $question = $this->derniere('fil.question');
        $this->assertEquals([['type' => 'message', 'id' => (int) $ici->id]], $question->proposal['sources']);
        $this->assertSame('A-t-il confirmé ?', $question->proposal['question']);
        $brouillon = $this->derniere('fil.brouillon');
        $this->assertEquals([['type' => 'message', 'id' => (int) $ici->id]], $brouillon->proposal['appuis']);
        $this->assertSame('court', $brouillon->proposal['ton']);
    }

    public function test_ac3_aucune_sorte_n_ecrit_un_message_et_l_etat_rend_la_proposition(): void
    {
        $this->ecrireUnMessage('Bonjour', $this->locataire);
        $avant = Message::query()->count();
        $engagements = Commitment::query()->count();

        $this->demander('question', ['question' => 'Quoi ?'])->assertStatus(202);
        $this->demander('brouillon', [])->assertStatus(202);

        $this->assertSame($avant, Message::query()->count());
        $this->assertSame($engagements, Commitment::query()->count());
        $etat = $this->etatDuCopilote($this->auteur)->assertOk();
        $this->assertSame('prete', $etat->json('data.sortes.question.statut'));
        $this->assertSame('prete', $etat->json('data.sortes.brouillon.statut'));
        $this->assertSame('Bonjour, nous revenons vers vous.', $etat->json('data.sortes.brouillon.proposition.texte'));

        // AC4 — le collègue du même fil ne lit pas la réponse de l'autre.
        $this->assertSame('aucun', $this->etatDuCopilote($this->collegue)->json('data.sortes.question.statut'));
    }

    /** TCK-3153 (P261.05) — ADR-0131 § 4 : une réponse invalide est un `copilote.echec`, jamais une proposition prête. */
    public function test_une_sortie_vide_se_lit_echec_le_jour_meme_et_une_nouvelle_demande_repart(): void
    {
        $this->ecrireUnMessage('Bonjour', $this->locataire);
        $this->sortieDuModele = ['reponse' => '', 'texte' => "  \n ", 'sources' => [], 'appuis' => []];
        $this->demander('question', ['question' => 'Quoi ?'])->assertStatus(202);
        $this->demander('brouillon', [])->assertStatus(202);

        $etat = $this->etatDuCopilote($this->auteur)->assertOk();
        foreach (['question', 'brouillon'] as $sorte) {
            $this->assertSame(['statut' => 'echec', 'code' => 'copilote.echec'], $etat->json('data.sortes.'.$sorte));
        }

        $this->travelTo(now()->addDay()->startOfDay()->addHours(8));
        $this->assertSame('aucun', $this->etatDuCopilote($this->auteur)->json('data.sortes.brouillon.statut'));

        $this->sortieDuModele = null;
        $this->demander('brouillon', [])->assertStatus(202);
        $this->assertSame('prete', $this->etatDuCopilote($this->auteur)->json('data.sortes.brouillon.statut'));
    }

    /** TCK-3161 (P261.06) — au-delà de 300 messages, la coupe se dit au modèle et se garde ; le brouillon ne change pas. */
    public function test_un_fil_plus_long_que_la_lecture_dit_sa_coupe_a_la_question_et_pas_au_brouillon(): void
    {
        $premier = $this->ecrireDesMessages(300, $this->locataire);
        $this->demander('question', ['question' => 'Quel loyer ?'])->assertStatus(202);
        $this->assertStringNotContainsString('ne sont pas fournis', $this->entreesRecues[0]);
        $complete = $this->derniere('fil.question')->proposal;
        $this->assertSame([300, (int) $premier->id, false], [$complete['messages_lus'], $complete['premier_message_lu_id'], $complete['plus_anciens_non_lus']]);

        $this->ecrireDesMessages(1, $this->locataire);
        $this->demander('question', ['question' => 'Quel loyer ?'])->assertStatus(202);
        $consigne = strstr($this->entreesRecues[1], 'Des messages plus anciens', false);
        $this->assertNotFalse($consigne);
        $this->assertStringContainsString('ne sont pas fournis', $consigne);
        $this->assertStringContainsString('300 derniers', $consigne);
        $coupee = $this->derniere('fil.question')->proposal;
        $deuxieme = (int) Message::query()->where('conversation_id', $this->fil->id)->where('id', '>', $premier->id)->min('id');
        $this->assertSame([300, $deuxieme, true], [$coupee['messages_lus'], $coupee['premier_message_lu_id'], $coupee['plus_anciens_non_lus']]);
        $this->assertSame(2, (int) AiCall::query()->latest('id')->value('prompt_version'));

        $this->demander('brouillon', [])->assertStatus(202);
        $this->assertStringNotContainsString('ne sont pas fournis', $this->entreesRecues[2]);
        $this->assertArrayNotHasKey('messages_lus', $this->derniere('fil.brouillon')->proposal);
    }

    /** TCK-3215 (P261.02, ADR-0131 § 2) — la question part masquée comme le fil ; la personne relit la sienne entière. */
    public function test_le_numero_et_l_adresse_de_la_question_n_atteignent_pas_le_modele(): void
    {
        $this->ecrireUnMessage('Bonjour', $this->locataire);
        $question = 'Le 77 123 45 67 ou awa.diop@exemple.sn a-t-il répondu ?';

        $this->demander('question', ['question' => $question])->assertStatus(202);

        $this->assertCount(1, $this->entreesRecues);
        $this->assertStringNotContainsString('77 123 45 67', $this->entreesRecues[0]);
        $this->assertStringNotContainsString('awa.diop@exemple.sn', $this->entreesRecues[0]);
        $this->assertStringContainsString('Le [TELEPHONE] ou [EMAIL] a-t-il répondu ?', $this->entreesRecues[0]);
        $this->assertSame($question, $this->etatDuCopilote($this->auteur)->assertOk()->json('data.sortes.question.proposition.question'));
    }

    /** TCK-3217 (P261.11) — le lien collé dans la question part masqué ; le prompt du brouillon défend de recopier la marque. */
    public function test_le_lien_de_la_question_n_atteint_pas_le_modele(): void
    {
        $this->ecrireUnMessage('Bonjour', $this->locataire);

        $this->demander('question', ['question' => 'A-t-il ouvert https://exemple.test/partage/abc?jeton=s3cret ?'])->assertStatus(202);
        $this->assertStringContainsString('A-t-il ouvert [LIEN] ?', $this->entreesRecues[0]);
        $this->assertStringNotContainsString('s3cret', $this->entreesRecues[0]);

        $this->demander('brouillon', [])->assertStatus(202);
        $this->assertSame(2, (int) AiCall::query()->where('usage_key', 'fil.brouillon')->sole()->prompt_version);
    }

    /** TCK-3165 (P261.11) — une seconde question ne se perd plus en silence ; un second brouillon attend le premier. */
    public function test_une_question_pendant_une_autre_est_refusee_sans_second_job(): void
    {
        $this->ecrireUnMessage('Bonjour', $this->locataire);
        Queue::fake();

        $this->demander('question', ['question' => 'Première ?'])->assertStatus(202);
        $this->demander('question', ['question' => 'Seconde ?'])->assertStatus(409)->assertJsonPath('code', 'copilote.question_en_cours');
        $this->demander('brouillon', [])->assertStatus(202);
        $this->demander('brouillon', [])->assertStatus(202)->assertJsonPath('data.statut', 'en_cours');

        Queue::assertPushed(DemanderAuCopilote::class, 2);
        Queue::assertPushed(DemanderAuCopilote::class, fn (DemanderAuCopilote $job) => ($job->demande['question'] ?? null) === 'Première ?');
    }

    /** TCK-3165 — l'agence (ou la configuration) coupe l'assistant entre la demande et le job : rien ne part. */
    #[TestWith(['agence'])]
    #[TestWith(['plateforme'])]
    public function test_un_assistant_coupe_avant_le_job_ne_transmet_rien(string $portee): void
    {
        $this->ecrireUnMessage('Bonjour', $this->locataire);
        Queue::fake();
        $this->demander('question', ['question' => 'Quoi ?'])->assertStatus(202);
        /** @var DemanderAuCopilote $job */
        $job = Queue::pushed(DemanderAuCopilote::class)->sole();

        if ($portee === 'agence') {
            $this->agence->forceFill(['settings' => ['copilot_enabled' => false] + (array) $this->agence->settings])->save();
        } else {
            config(['ai.copilote.actif' => false]);
        }
        app()->call([$job, 'handle']);

        $this->assertSame([], $this->entreesRecues);
        $this->assertSame(0, AiCall::query()->count());
        $this->assertSame($portee, $this->etatDuCopilote($this->auteur)->json('data.sortes.question.portee'));
    }

    public function test_la_question_est_requise_et_bornee_le_ton_ferme(): void
    {
        $this->demander('question', [])->assertStatus(422);
        $this->demander('question', ['question' => str_repeat('a', 501)])->assertStatus(422);
        $this->demander('brouillon', ['ton' => 'long'])->assertStatus(422);
        $this->assertSame([], $this->entreesRecues);
    }

    public function test_une_sorte_coupee_rend_409_sans_appel(): void
    {
        config(['ai.copilote.fonctions.brouillon' => false]);

        $this->demander('brouillon', [])->assertStatus(409)->assertJsonPath('code', 'copilote.coupe');
        $this->assertSame([], $this->entreesRecues);
    }

    /** @param  array<string, mixed>  $corps */
    private function demander(string $sorte, array $corps): TestResponse
    {
        Sanctum::actingAs($this->auteur);

        return $this->postJson('/api/conversations/'.$this->fil->id.'/copilote/'.$sorte, $corps);
    }

    private function derniere(string $usage): AiSuggestion
    {
        return AiSuggestion::query()->where('usage_key', $usage)->orderByDesc('id')->firstOrFail();
    }

    private function autreFil(): Conversation
    {
        return $this->groupe([$this->auteur, $this->locataire]);
    }

    /** @return list<array<string, mixed>> */
    private function appuis(Message $ici, Message $ailleurs): array
    {
        return [
            ['nature' => 'message', 'id' => (int) $ici->id, 'objet_type' => ''],
            ['nature' => 'message', 'id' => (int) $ailleurs->id, 'objet_type' => ''],
            ['nature' => 'message', 'id' => 999999, 'objet_type' => ''],
            ['nature' => 'objet', 'id' => (int) $this->bail->id + 1000, 'objet_type' => 'lease'],
        ];
    }
}
