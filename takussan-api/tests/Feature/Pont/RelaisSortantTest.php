<?php

namespace Tests\Feature\Pont;

use App\Jobs\RelayerMessageAuPont;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\MessageRelay;
use App\Models\NotificationDeliveryAttempt;
use App\Models\User;
use App\Notifications\CodedNotification;
use App\Services\Pont\EtatDAccord;
use App\Services\Pont\JointsParLePont;
use App\Services\Pont\ResultatDEnvoi;
use Illuminate\Database\Events\QueryExecuted;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Support\Facades\Storage;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\TestWith;
use Tests\ApiTestCase;
use Tests\Support\Pont\FauxCanal;
use Tests\Support\SceneDuPont;

/**
 * TCK-2981 (ADR-0132 §§ 0, 3, 4) — le pont sortant, sur le FAUX pilote placé en tête de l'ordre de repli (aucun
 * canal nommé en dur), puis le SMS : l'invitation, l'accord, le relais par destinataire, la non-fuite.
 */
class RelaisSortantTest extends ApiTestCase
{
    use RefreshDatabase;
    use SceneDuPont;

    protected function setUp(): void
    {
        parent::setUp();
        FauxCanal::remettreAZero();
        $this->monterLePont();
        config()->set('messagerie.canaux.'.FauxCanal::NOM, ['actif' => true, 'pilote' => FauxCanal::class]);
        config()->set('messagerie.repli', [FauxCanal::NOM, 'sms']);
        FauxCanal::$numeros = ['FAUX-A' => $this->agence->id];
        FauxCanal::$boutons = true;
    }

    private function inviter(?int $userId = null): TestResponse
    {
        Sanctum::actingAs($this->auteur);

        return $this->postJson('/api/conversations/'.$this->fil->id.'/pont/invitations', ['user_id' => $userId ?? $this->bailleur->id]);
    }

    private function accepter(): void
    {
        $invitation = MessageRelay::query()->where('purpose', MessageRelay::PURPOSE_INVITATION)->latest('id')->firstOrFail();
        $this->withHeaders(['X-Faux-Signature' => 'ok'])->postJson('/api/webhooks/messagerie/faux/'.FauxCanal::JETON, [
            'messages' => [['de' => self::TEL_BAILLEUR, 'vers' => 'FAUX-A', 'id' => 'faux-in-'.$invitation->id, 'bouton' => 'pont-invitation:'.$invitation->id]],
        ])->assertOk();
    }

    private function joindre(): void
    {
        $this->inviter()->assertCreated();
        $this->accepter();
        FauxCanal::$envois = [];
    }

    /** @return list<array<string, mixed>> */
    private function relaisDe(int $messageId): array
    {
        return MessageRelay::query()->where('message_id', $messageId)->where('direction', 'out')->orderBy('id')->get()->toArray();
    }

    public function test_l_invitation_part_avec_son_bouton_et_rien_d_autre_avant_l_accord(): void
    {
        $this->inviter()->assertCreated();

        $this->assertCount(1, FauxCanal::$envois);
        $this->assertStringStartsWith('pont-invitation:', (string) FauxCanal::$envois[0]['contexte']['bouton_reponse']);

        // AC2 — avant l'accord : rien ne part, le message attend.
        $m = $this->ecrireUnMessage('Le plombier passe mardi.');
        $this->assertCount(1, FauxCanal::$envois);
        $this->assertSame(MessageRelay::STATUS_EN_ATTENTE_ACCORD, $this->relaisDe($m->id)[0]['status']);
    }

    public function test_a_l_accord_les_messages_en_attente_partent_dans_l_ordre(): void
    {
        $this->inviter()->assertCreated();
        $premier = $this->ecrireUnMessage('Premier.');
        $second = $this->ecrireUnMessage('Second.');
        FauxCanal::$envois = [];

        $this->accepter();

        $this->assertSame(EtatDAccord::Accorde, FauxCanal::$accords[self::TEL_BAILLEUR]);
        $this->assertCount(2, FauxCanal::$envois);
        $this->assertStringEndsWith('Premier.', (string) FauxCanal::$envois[0]['texte']);
        $this->assertStringEndsWith('Second.', (string) FauxCanal::$envois[1]['texte']);
        $this->assertDatabaseHas('messages', ['conversation_id' => $this->fil->id, 'type' => 'system', 'content' => 'pont.accord', 'visibility' => 'team']);
        foreach ([$premier, $second] as $m) {
            $this->assertSame(MessageRelay::STATUS_ENVOYE, collect($this->relaisDe($m->id))->last()['status']);
        }
    }

    public function test_fenetre_ouverte_texte_fermee_gabarit_sans_gabarit_sms(): void
    {
        $this->joindre();
        FauxCanal::$gabarits = true;

        $ouvert = $this->ecrireUnMessage('Ouvert.');
        FauxCanal::$fenetre = false;
        $ferme = $this->ecrireUnMessage('Fermé.');
        FauxCanal::$gabarits = false;
        $sms = $this->ecrireUnMessage('Secours.');

        $this->assertSame(['text', 'template'], array_column(FauxCanal::$envois, 'forme'));
        $this->assertSame('pont_nouveau_message', FauxCanal::$envois[1]['gabarit']);
        $this->assertSame(['faux', 'text'], [$this->relaisDe($ouvert->id)[0]['channel'], $this->relaisDe($ouvert->id)[0]['form']]);
        $this->assertSame('template', $this->relaisDe($ferme->id)[0]['form']);
        $this->assertCount(1, $this->relaisDe($sms->id));
        $this->assertSame(['sms', 'sms', 'envoye'], [$this->relaisDe($sms->id)[0]['channel'], $this->relaisDe($sms->id)[0]['form'], $this->relaisDe($sms->id)[0]['status']]);
    }

    public function test_echec_sur_puis_sms_echec_ambigu_rien_de_plus(): void
    {
        $this->joindre();
        FauxCanal::$resultats['text'] = new ResultatDEnvoi(ResultatDEnvoi::ECHEC, forme: 'text', motif: 'refus');
        $sur = $this->ecrireUnMessage('Sûr.');
        $this->assertSame('sms', $this->relaisDe($sur->id)[0]['channel']);

        FauxCanal::$resultats['text'] = new ResultatDEnvoi(ResultatDEnvoi::ECHEC, forme: 'text', ambigu: true, motif: 'delai');
        $ambigu = $this->ecrireUnMessage('Ambigu.');
        $this->assertCount(1, $this->relaisDe($ambigu->id));
        $this->assertSame(['faux', 'echec'], [$this->relaisDe($ambigu->id)[0]['channel'], $this->relaisDe($ambigu->id)[0]['status']]);
    }

    public function test_apres_stop_rien_ne_part_pas_meme_un_sms(): void
    {
        $this->joindre();
        FauxCanal::$accords[self::TEL_BAILLEUR] = EtatDAccord::Oppose;

        $m = $this->ecrireUnMessage('Après STOP.');

        $this->assertSame([], FauxCanal::$envois);
        $this->assertCount(1, $this->relaisDe($m->id));
        $this->assertSame([null, 'non_envoye'], [$this->relaisDe($m->id)[0]['channel'], $this->relaisDe($m->id)[0]['status']]);
    }

    public function test_note_d_equipe_avis_et_message_d_un_non_personnel_ne_partent_jamais(): void
    {
        $this->joindre();
        $this->locataire->forceFill(['phone' => '+221770000001', 'phone_verified_at' => now()])->save();

        $note = $this->ecrireUneNote('Ne pas relayer.');
        $duLocataire = $this->ecrireUnMessage('Du locataire.', $this->locataire);

        $this->assertSame([], FauxCanal::$envois);
        $this->assertSame([], $this->relaisDe($note->id));
        $this->assertSame([], $this->relaisDe($duLocataire->id));

        // AC1 — la garde est AU DÉPART du relais, pas seulement chez l'appelant : un job mis en file pour une note
        // (la file d'attente d'accord, un appelant futur) ne l'envoie pas davantage.
        RelayerMessageAuPont::dispatchSync($note->id, $this->bailleur->id);
        RelayerMessageAuPont::dispatchSync($duLocataire->id, $this->bailleur->id);
        $this->assertSame([], FauxCanal::$envois);
        $this->assertSame([], $this->relaisDe($note->id));
    }

    public function test_un_joint_ne_recoit_pas_message_received_sur_le_mobile(): void
    {
        $this->joindre();
        $avant = NotificationDeliveryAttempt::query()->count();
        Notification::fake();

        $this->ecrireUnMessage('Bonjour.');

        Notification::assertSentTo($this->bailleur, CodedNotification::class, function ($n, array $canaux) {
            return ! in_array('whatsapp', $canaux, true) && ! in_array('sms', $canaux, true) && $n->mobileBorne === false;
        });
        $this->assertSame($avant, NotificationDeliveryAttempt::query()->count());
    }

    public function test_joindre_dans_un_second_fil_ne_reinvite_pas_mais_une_autre_source_d_accord_si(): void
    {
        $this->joindre();
        $second = $this->groupe([$this->auteur, $this->bailleur], ['subject' => 'Autre fil', 'lease_id' => $this->bail->id, 'property_id' => $this->bien->id]);
        Sanctum::actingAs($this->auteur);
        $this->postJson('/api/conversations/'.$second->id.'/pont/invitations', ['user_id' => $this->bailleur->id])->assertCreated();
        $this->assertSame([], FauxCanal::$envois);
        $this->assertDatabaseHas('message_relays', ['conversation_id' => $second->id, 'purpose' => 'invitation', 'status' => 'accepte']);

        // Un `opted_in` sans compte du pont (alerte de recherche) : l'invitation part.
        $this->collegue->forceFill(['phone' => '+221775550000', 'phone_verified_at' => now()])->save();
        FauxCanal::$accords['+221775550000'] = EtatDAccord::Accorde;
        $this->postJson('/api/conversations/'.$this->fil->id.'/pont/invitations', ['user_id' => $this->collegue->id])->assertCreated();
        $this->assertCount(1, FauxCanal::$envois);
    }

    public function test_droits_et_codes_de_l_invitation(): void
    {
        // Un client, un agent d'une autre agence : 403.
        Sanctum::actingAs($this->locataire);
        $this->postJson('/api/conversations/'.$this->fil->id.'/pont/invitations', ['user_id' => $this->bailleur->id])->assertForbidden();
        Sanctum::actingAs($this->agentAilleurs);
        $this->postJson('/api/conversations/'.$this->fil->id.'/pont/invitations', ['user_id' => $this->bailleur->id])->assertForbidden();

        $this->inviter($this->agentDeLAgence($this->agence)->id)->assertStatus(422)->assertJsonPath('code', 'pont.not_participant');
        $this->locataire->forceFill(['phone' => null])->save();
        $this->inviter($this->locataire->id)->assertStatus(422)->assertJsonPath('code', 'pont.no_phone');
        FauxCanal::$accords[self::TEL_BAILLEUR] = EtatDAccord::Oppose;
        $this->inviter()->assertStatus(422)->assertJsonPath('code', 'pont.opted_out');
        FauxCanal::$accords = [];
        $this->joindre();
        $this->inviter()->assertStatus(422)->assertJsonPath('code', 'pont.already_joined');
    }

    /** TCK-3105 — une invitation qui n'est pas partie n'est pas un succès : un code par cas, rien « en attente ». */
    public function test_une_invitation_qui_n_est_pas_partie_rend_un_code_par_cas(): void
    {
        FauxCanal::$resultats['text'] = new ResultatDEnvoi(ResultatDEnvoi::ECHEC, forme: 'text', motif: 'refus');
        $this->inviter()->assertStatus(422)->assertJsonPath('code', 'pont.invitation_refused');

        FauxCanal::$resultats['text'] = new ResultatDEnvoi(ResultatDEnvoi::ECHEC, forme: 'text', ambigu: true, motif: 'delai');
        $this->inviter()->assertStatus(422)->assertJsonPath('code', 'pont.invitation_uncertain');

        // Fenêtre fermée, aucun gabarit approuvé : rien n'a été tenté.
        FauxCanal::$resultats = [];
        FauxCanal::$fenetre = false;
        $this->inviter()->assertStatus(422)->assertJsonPath('code', 'pont.invitation_unavailable');

        $this->assertSame(['echec', 'echec', 'non_envoye'], MessageRelay::query()->where('purpose', MessageRelay::PURPOSE_INVITATION)->orderBy('id')->pluck('status')->all());
        $pont = $this->getJson('/api/conversations/'.$this->fil->id.'/context')->assertOk()->json('data.pont.'.$this->bailleur->id);
        $this->assertFalse($pont['invitation_en_attente']);
        $this->assertTrue($pont['invitable']);

        FauxCanal::$fenetre = true;
        $this->inviter()->assertCreated();
        $this->assertTrue($this->getJson('/api/conversations/'.$this->fil->id.'/context')->json('data.pont.'.$this->bailleur->id.'.invitation_en_attente'));
    }

    public function test_relays_et_numero_absents_des_reponses_du_fil(): void
    {
        $this->joindre();
        $this->ecrireUnMessage('Visible.');

        Sanctum::actingAs($this->locataire);
        $corps = $this->getJson('/api/conversations/'.$this->fil->id.'/messages')->assertOk()->getContent();
        $this->assertStringNotContainsString(self::TEL_BAILLEUR, (string) $corps);
        $this->assertStringNotContainsString(ltrim(self::TEL_BAILLEUR, '+'), (string) $corps);
        $this->assertStringNotContainsString('"relays"', (string) $corps);
        $contexte = $this->getJson('/api/conversations/'.$this->fil->id.'/context')->assertOk();
        $this->assertArrayNotHasKey('pont', (array) $contexte->json('data'));
        $this->assertStringNotContainsString(ltrim(self::TEL_BAILLEUR, '+'), (string) $contexte->getContent());
    }

    public function test_le_personnel_lit_les_relais_et_le_pont_sans_numero(): void
    {
        $this->joindre();
        $m = $this->ecrireUnMessage('Visible.');

        Sanctum::actingAs($this->collegue);
        $page = $this->getJson('/api/conversations/'.$this->fil->id.'/messages')->assertOk();
        $ligne = collect($page->json('data'))->firstWhere('id', $m->id);
        $this->assertSame([['user_id' => $this->bailleur->id, 'channel' => 'faux', 'form' => 'text', 'status' => 'envoye']],
            array_map(fn (array $r) => array_diff_key($r, ['at' => 1]), $ligne['relays']));
        $this->assertNotNull($ligne['relays'][0]['at']);
        $this->assertStringNotContainsString(ltrim(self::TEL_BAILLEUR, '+'), (string) $page->getContent());

        $contexte = $this->getJson('/api/conversations/'.$this->fil->id.'/context')->assertOk();
        $pont = $contexte->json('data.pont');
        $this->assertTrue($pont[(string) $this->bailleur->id]['joint']);
        $this->assertSame('faux', $pont[(string) $this->bailleur->id]['canal']);
        $this->assertNotNull($pont[(string) $this->bailleur->id]['accord_at']);
        $this->assertNotNull($pont[(string) $this->bailleur->id]['fenetre_jusqu_a']);
        $this->assertFalse($pont[(string) $this->bailleur->id]['invitable']);
        $this->assertArrayNotHasKey((string) $this->collegue->id, $pont);
        $this->assertStringNotContainsString(ltrim(self::TEL_BAILLEUR, '+'), (string) $contexte->getContent());
    }

    /** @param  list<array{id: string, statut: string}>  $accuses */
    private function accuses(array $accuses): void
    {
        $this->withHeaders(['X-Faux-Signature' => 'ok'])->postJson('/api/webhooks/messagerie/faux/'.FauxCanal::JETON, ['accuses' => $accuses])->assertOk();
    }

    /** TCK-3111 — une pièce ne part pas : le personnel le lit, personne d'autre, et l'état du pont n'en change pas. */
    public function test_une_piece_envoyee_a_une_personne_jointe_se_signale_au_personnel_seul(): void
    {
        Storage::fake(config('media-library.disk_name'));
        $envoyer = function (User $auteur, array $extra = []): int {
            Sanctum::actingAs($auteur);

            return (int) $this->post('/api/conversations/'.$this->fil->id.'/messages', ['type' => 'image', 'file' => UploadedFile::fake()->image('fuite.jpg')] + $extra, ['Accept' => 'application/json'])->assertCreated()->json('data.id');
        };
        $relais = function (User $lecteur, int $id): mixed {
            Sanctum::actingAs($lecteur);

            return collect($this->getJson('/api/conversations/'.$this->fil->id.'/messages')->assertOk()->json('data'))->firstWhere('id', $id)['relays'] ?? null;
        };

        $avant = $envoyer($this->auteur);
        $this->assertSame([], $relais($this->collegue, $avant), 'personne n’est joint : rien à dire');

        $this->joindre();
        $photo = $envoyer($this->auteur);
        $this->assertSame([], FauxCanal::$envois);
        $this->assertSame([['user_id' => $this->bailleur->id, 'channel' => 'faux', 'form' => null, 'status' => 'non_relaye']],
            array_map(fn (array $r) => array_diff_key($r, ['at' => 1]), $relais($this->collegue, $photo)));
        $this->assertNull($relais($this->locataire, $photo));
        $this->assertNull(MessageRelay::query()->where('message_id', $photo)->sole()->phone);

        // Une note d'équipe et la pièce d'un client : rien.
        $this->assertSame([], $relais($this->collegue, $envoyer($this->auteur, ['visibility' => 'team'])));
        $this->assertSame([], $relais($this->collegue, $envoyer($this->locataire)));

        // Le canal d'un texte parti par SMS reste celui de la personne après une pièce, et la pièce le nomme.
        FauxCanal::$fenetre = false;
        $this->ecrireUnMessage('Secours.');
        $this->assertSame('sms', $relais($this->collegue, $envoyer($this->auteur))[0]['channel']);
    }

    public function test_les_accuses_font_avancer_le_relais_sans_jamais_reculer(): void
    {
        $this->joindre();
        $m = $this->ecrireUnMessage('Suivi.');
        $id = (string) $this->relaisDe($m->id)[0]['provider_message_id'];

        $this->accuses([['id' => $id, 'statut' => 'delivered'], ['id' => $id, 'statut' => 'read'], ['id' => $id, 'statut' => 'delivered']]);

        $relais = $this->relaisDe($m->id)[0];
        $this->assertSame('lu', $relais['status']);
        $this->assertNotNull($relais['delivered_at']);
        $this->assertNotNull($relais['read_at']);
    }

    public function test_un_echec_tardif_repart_une_fois_par_le_canal_suivant(): void
    {
        $this->joindre();
        $m = $this->ecrireUnMessage('Tardif.');
        $id = (string) $this->relaisDe($m->id)[0]['provider_message_id'];

        $this->accuses([['id' => $id, 'statut' => 'failed']]);
        $this->accuses([['id' => $id, 'statut' => 'failed']]);

        $relais = $this->relaisDe($m->id);
        $this->assertCount(2, $relais);
        $this->assertSame(['faux', 'echec'], [$relais[0]['channel'], $relais[0]['status']]);
        $this->assertSame(['sms', 'envoye'], [$relais[1]['channel'], $relais[1]['status']]);
    }

    public function test_un_echec_tardif_apres_stop_ne_repart_pas(): void
    {
        $this->joindre();
        $m = $this->ecrireUnMessage('Tardif.');
        $id = (string) $this->relaisDe($m->id)[0]['provider_message_id'];
        FauxCanal::$accords[self::TEL_BAILLEUR] = EtatDAccord::Oppose;

        $this->accuses([['id' => $id, 'statut' => 'failed']]);

        $relais = $this->relaisDe($m->id);
        $this->assertSame(['echec', 'non_envoye'], array_column($relais, 'status'));
        $this->assertNull($relais[1]['channel']);
    }

    private function invitation(?int $filId = null): MessageRelay
    {
        return MessageRelay::query()->where('purpose', MessageRelay::PURPOSE_INVITATION)
            ->where('conversation_id', $filId ?? $this->fil->id)->latest('id')->firstOrFail();
    }

    /**
     * TCK-3097 (ADR-0132 § 4) — l'accusé de l'invitation et la réponse à son bouton sont deux webhooks : l'accusé qui
     * arrive après l'accord ne le défait pas.
     */
    #[TestWith(['delivered'])]
    #[TestWith(['read'])]
    #[TestWith(['failed'])]
    public function test_un_accuse_de_l_invitation_apres_l_accord_ne_defait_pas_l_accord(string $statut): void
    {
        $this->joindre();
        $avant = $this->invitation();

        $this->travel(1)->hours();
        $this->accuses([['id' => (string) $avant->provider_message_id, 'statut' => $statut]]);

        $apres = $this->invitation();
        $this->assertSame(MessageRelay::STATUS_ACCEPTE, $apres->status);
        $this->assertSame($statut !== 'failed', $apres->delivered_at !== null);
        $this->assertSame($statut === 'read', $apres->read_at !== null);
        // `updated_at` date l'accord : `JointsParLePont` y compare le dernier message de la personne.
        $this->assertEquals($avant->updated_at, $apres->updated_at);
        $this->assertSame(JointsParLePont::JOINT, app(JointsParLePont::class)->etat($this->fil, $this->bailleur->id));
        $this->ecrireUnMessage('Après l’accusé.');
        $this->assertCount(1, FauxCanal::$envois);
    }

    /** TCK-3097 — l'accusé ne remet pas « jointe » une personne revenue dans l'application après son accord. */
    public function test_un_accuse_de_l_invitation_ne_rejoint_pas_qui_ecrit_depuis_l_application(): void
    {
        $this->joindre();
        $this->travel(1)->hours();
        $this->ecrireUnMessage('Je suis dans l’application.', $this->bailleur);
        $this->travel(1)->hours();

        $this->accuses([['id' => (string) $this->invitation()->provider_message_id, 'statut' => 'read']]);

        $this->assertNotNull($this->invitation()->read_at);
        $this->assertNull(app(JointsParLePont::class)->etat($this->fil, $this->bailleur->id));
    }

    /** TCK-3097 — l'accord et l'accusé peuvent se croiser : le relais se relit sous verrou avant d'être écrit. */
    public function test_l_accuse_relit_le_relais_sous_verrou(): void
    {
        $this->joindre();
        $verrous = [];
        DB::listen(function (QueryExecuted $q) use (&$verrous): void {
            if (str_contains($q->sql, 'message_relays') && str_contains(strtolower($q->sql), 'for update')) {
                $verrous[] = $q->sql;
            }
        });

        $this->accuses([['id' => (string) $this->invitation()->provider_message_id, 'statut' => 'read']]);

        $this->assertCount(1, $verrous);
    }

    /** Un second fil de la même agence, où le bailleur est invité aussi. */
    private function secondFil(): Conversation
    {
        $second = $this->groupe([$this->auteur, $this->bailleur], ['subject' => 'Autre fil', 'lease_id' => $this->bail->id, 'property_id' => $this->bien->id]);
        $this->inviterDans($second);

        return $second;
    }

    private function inviterDans(Conversation $fil): void
    {
        Sanctum::actingAs($this->auteur);
        $this->postJson('/api/conversations/'.$fil->id.'/pont/invitations', ['user_id' => $this->bailleur->id])->assertCreated();
    }

    private function toucherLeBouton(MessageRelay $invitation): void
    {
        $this->withHeaders(['X-Faux-Signature' => 'ok'])->postJson('/api/webhooks/messagerie/faux/'.FauxCanal::JETON, [
            'messages' => [['de' => self::TEL_BAILLEUR, 'vers' => 'FAUX-A', 'id' => 'faux-in-'.uniqid(), 'bouton' => 'pont-invitation:'.$invitation->id]],
        ])->assertOk();
    }

    private function avisDAccord(Conversation $fil): int
    {
        return Message::query()->where('conversation_id', $fil->id)->where('content', 'pont.accord')->count();
    }

    /** TCK-3101 (ADR-0132 § 3) — l'accord vaut pour le numéro, pas pour un fil : les messages en attente de l'autre fil partent aussi. */
    public function test_un_accord_vaut_pour_tous_les_fils_ou_la_personne_est_invitee(): void
    {
        $this->inviter()->assertCreated();
        $second = $this->secondFil();
        // Un compte invité au même moment, qui n'a rien répondu : l'accord d'un autre ne l'engage pas.
        $this->locataire->forceFill(['phone' => '+221770000001', 'phone_verified_at' => now()])->save();
        $this->inviter($this->locataire->id)->assertCreated();
        $this->ecrireUnMessage('Dans le premier.');
        $this->ecrireUnMessage('Dans le second.', fil: $second);
        FauxCanal::$envois = [];

        $this->toucherLeBouton(MessageRelay::query()->where('purpose', MessageRelay::PURPOSE_INVITATION)
            ->where('conversation_id', $this->fil->id)->where('user_id', $this->bailleur->id)->sole());

        $joints = app(JointsParLePont::class);
        $this->assertSame(JointsParLePont::JOINT, $joints->etat($this->fil, $this->bailleur->id));
        $this->assertSame(JointsParLePont::JOINT, $joints->etat($second, $this->bailleur->id));
        $this->assertSame(JointsParLePont::EN_ATTENTE, $joints->etat($this->fil, $this->locataire->id));
        $this->assertSame([self::TEL_BAILLEUR, self::TEL_BAILLEUR], array_column(FauxCanal::$envois, 'telephone'));
        $this->assertStringEndsWith('Dans le premier.', (string) FauxCanal::$envois[0]['texte']);
        $this->assertStringEndsWith('Dans le second.', (string) FauxCanal::$envois[1]['texte']);
        $this->assertSame([1, 1], [$this->avisDAccord($this->fil), $this->avisDAccord($second)]);
    }

    /** TCK-3101 — réinvitée dans le même fil, la personne peut toucher le bouton de l'un ou l'autre message. */
    public function test_le_bouton_de_la_premiere_invitation_vaut_apres_une_reinvitation(): void
    {
        $this->inviter()->assertCreated();
        $premiere = $this->invitation();
        $this->inviter()->assertCreated();

        $this->toucherLeBouton($premiere);

        $this->assertSame(JointsParLePont::JOINT, app(JointsParLePont::class)->etat($this->fil, $this->bailleur->id));
        $this->assertSame(1, $this->avisDAccord($this->fil));
    }

    /** TCK-3101 — « Joindre » qui joint d'emblée fait partir ce qui attendait dans ce fil (ici, invitée par un autre canal). */
    public function test_joindre_d_emblee_vide_l_attente_du_fil(): void
    {
        $this->inviter()->assertCreated();
        $second = $this->secondFil();
        $this->invitation($second->id)->forceFill(['channel' => 'autre'])->save();
        $this->ecrireUnMessage('En attente.', fil: $second);
        $this->toucherLeBouton($this->invitation());
        $this->assertSame(JointsParLePont::EN_ATTENTE, app(JointsParLePont::class)->etat($second, $this->bailleur->id));
        FauxCanal::$envois = [];

        $this->inviterDans($second);

        $this->assertCount(1, FauxCanal::$envois);
        $this->assertStringEndsWith('En attente.', (string) FauxCanal::$envois[0]['texte']);
    }

    private function retirerLeBailleur(): void
    {
        $this->fil->participants()->updateExistingPivot($this->bailleur->id, ['left_at' => now()]);
    }

    /** TCK-3103 (ADR-0132 § 4) — on ne joint qu'un participant ACTIF : le job rejuge la participation au départ. */
    public function test_retiree_du_fil_avant_l_accord_la_personne_ne_recoit_rien(): void
    {
        $this->inviter()->assertCreated();
        $m = $this->ecrireUnMessage('Écrit avant le retrait.');
        $this->retirerLeBailleur();
        FauxCanal::$envois = [];

        $this->accepter();

        $this->assertSame([], FauxCanal::$envois);
        $this->assertSame([MessageRelay::STATUS_REPRIS], array_column($this->relaisDe($m->id), 'status'));
    }

    /** TCK-3103 — le repli d'un échec tardif passe par le même job. */
    public function test_un_echec_tardif_apres_le_retrait_ne_repart_pas(): void
    {
        $this->joindre();
        $m = $this->ecrireUnMessage('Tardif.');
        $this->retirerLeBailleur();

        $this->accuses([['id' => (string) $this->relaisDe($m->id)[0]['provider_message_id'], 'statut' => 'failed']]);

        $this->assertSame([MessageRelay::STATUS_ECHEC], array_column($this->relaisDe($m->id), 'status'));
    }
}
