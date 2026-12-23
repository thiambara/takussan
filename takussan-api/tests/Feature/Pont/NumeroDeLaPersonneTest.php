<?php

namespace Tests\Feature\Pont;

use App\Models\ActionLink;
use App\Models\Enums\VisitStatus;
use App\Models\Message;
use App\Models\MessageRelay;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Messaging\EvenementsDuFil;
use App\Services\Pont\JointsParLePont;
use App\Services\Pont\PersonneDuPont;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use Tests\ApiTestCase;
use Tests\Support\Pont\FauxCanal;
use Tests\Support\SceneDuPont;

/**
 * TCK-3171 (ADR-0132, amendement du 2026-12-23, § 1) — à quel numéro le pont écrit : celui qui a accepté, ou celui du
 * dernier message reçu s'il est plus récent ; jamais d'office le numéro principal. Un numéro remplacé n'hérite pas de
 * l'accord, et un STOP vaut pour toute la personne.
 */
class NumeroDeLaPersonneTest extends ApiTestCase
{
    use RefreshDatabase;
    use SceneDuPont;

    private const SECOND = '+33612345678';

    private const NEUF = '+221776660000';

    protected function setUp(): void
    {
        parent::setUp();
        FauxCanal::remettreAZero();
        $this->monterLePont();
        config()->set('messagerie.canaux.'.FauxCanal::NOM, ['actif' => true, 'pilote' => FauxCanal::class]);
        config()->set('messagerie.repli', [FauxCanal::NOM, 'sms']);
        FauxCanal::$numeros = ['FAUX-A' => $this->agence->id];
        FauxCanal::$boutons = true;
        $this->bailleur->forceFill(['secondary_phone' => self::SECOND, 'secondary_phone_verified_at' => now()])->save();
        $this->agence->update(['settings' => array_replace($this->agence->settings ?? [], ['owners_confirm_visits' => true])]);
    }

    private function inviter(): TestResponse
    {
        Sanctum::actingAs($this->auteur);

        return $this->postJson('/api/conversations/'.$this->fil->id.'/pont/invitations', ['user_id' => $this->bailleur->id]);
    }

    /** @param  array<string, string>  $corps */
    private function recevoirDuFaux(string $de, array $corps): void
    {
        $this->withHeaders(['X-Faux-Signature' => 'ok'])->postJson('/api/webhooks/messagerie/faux/'.FauxCanal::JETON, [
            'messages' => [['de' => $de, 'vers' => 'FAUX-A', 'id' => 'faux-in-'.uniqid('', true)] + $corps],
        ])->assertOk();
    }

    private function accepter(string $de = self::TEL_BAILLEUR): void
    {
        $id = MessageRelay::query()->where('purpose', MessageRelay::PURPOSE_INVITATION)->latest('id')->value('id');
        $this->recevoirDuFaux($de, ['bouton' => 'pont-invitation:'.$id]);
    }

    private function joindre(): void
    {
        $this->inviter()->assertCreated();
        $this->accepter();
        FauxCanal::$envois = [];
        $this->travel(1)->minutes();
    }

    /** @return list<string> */
    private function numerosEcrits(): array
    {
        return array_column(FauxCanal::$envois, 'telephone');
    }

    private function etat(): ?string
    {
        return app(JointsParLePont::class)->etat($this->fil, $this->bailleur->id);
    }

    private function visiteReprogrammee(): void
    {
        $visite = PropertyVisit::factory()->create([
            'property_id' => $this->bien->id, 'visitor_id' => User::factory()->create()->id, 'agent_id' => $this->auteur->id,
            'status' => VisitStatus::Scheduled, 'scheduled_at' => now()->addDays(3), 'duration_minutes' => 30,
        ]);
        app(EvenementsDuFil::class)->ecrire($this->fil, $visite, 'visit.rescheduled', ['scheduled_at' => null], [$this->bailleur]);
    }

    public function test_la_reponse_et_le_lien_partent_au_second_numero_qui_a_ecrit(): void
    {
        $this->recevoirDuFaux(self::SECOND, ['texte' => 'Bonjour.']);
        $this->assertSame(JointsParLePont::JOINT, $this->etat());

        $this->ecrireUnMessage('Bien reçu.');
        $this->visiteReprogrammee();

        $this->assertSame([self::SECOND, self::SECOND], $this->numerosEcrits());
        // Le code de signature part au numéro du lien : celui-ci, pas le principal.
        $this->assertSame(self::SECOND, ActionLink::query()->sole()->phone);
    }

    public function test_le_plus_recent_de_l_accord_et_du_dernier_message_recu_l_emporte(): void
    {
        $this->joindre();
        $this->ecrireUnMessage('Au numéro qui a accepté.');
        $this->travel(1)->minutes();
        $this->recevoirDuFaux(self::SECOND, ['texte' => 'Je suis en France.']);
        $this->ecrireUnMessage('Au second.');
        $this->travel(1)->minutes();
        $this->recevoirDuFaux(self::TEL_BAILLEUR, ['texte' => 'De retour.']);
        $this->ecrireUnMessage('Au principal.');

        $this->assertSame([self::TEL_BAILLEUR, self::SECOND, self::TEL_BAILLEUR], $this->numerosEcrits());
    }

    public function test_un_numero_principal_remplace_n_herite_pas_de_l_accord(): void
    {
        $this->joindre();
        $this->bailleur->forceFill(['phone' => self::NEUF, 'phone_verified_at' => now()])->save();

        $this->ecrireUnMessage('Rien ne part.');
        $this->visiteReprogrammee();

        $this->assertSame([], FauxCanal::$envois);
        $this->assertSame(0, ActionLink::query()->count());
        $this->assertNull($this->etat());
        $pont = $this->getJson('/api/conversations/'.$this->fil->id.'/context')->assertOk()->json('data.pont.'.$this->bailleur->id);
        $this->assertFalse($pont['joint']);
        $this->assertTrue($pont['invitable']);

        // À inviter de nouveau : l'invitation part au numéro neuf, et son accord la rejoint.
        $this->inviter()->assertCreated();
        $this->assertSame([self::NEUF], $this->numerosEcrits());
        $this->accepter(self::NEUF);
        $this->assertSame(JointsParLePont::JOINT, $this->etat());
        FauxCanal::$envois = [];
        $this->ecrireUnMessage('Au neuf.');
        $this->assertSame([self::NEUF], $this->numerosEcrits());
    }

    public function test_un_stop_du_second_numero_arrete_le_pont_pour_toute_la_personne(): void
    {
        $this->joindre();

        $this->recevoirDuFaux(self::SECOND, ['texte' => 'STOP']);
        $m = $this->ecrireUnMessage('Après STOP.');
        $this->visiteReprogrammee();

        $this->assertSame([], FauxCanal::$envois);
        $this->assertSame('non_envoye', MessageRelay::query()->where('message_id', $m->id)->sole()->status);
        $this->inviter()->assertStatus(422)->assertJsonPath('code', 'pont.opted_out');
        $pont = $this->getJson('/api/conversations/'.$this->fil->id.'/context')->json('data.pont.'.$this->bailleur->id);
        $this->assertNotNull($pont['opposition_at']);
        $this->assertFalse($pont['invitable']);
        // L'équipe l'apprend dans le fil, bien que ce numéro n'y ait aucun relais.
        $this->assertSame(1, Message::query()->where('conversation_id', $this->fil->id)->where('content', 'pont.stop')->count());

        // Un message ordinaire de l'autre numéro n'est pas un START : rien ne repart.
        $this->travel(1)->minutes();
        $this->recevoirDuFaux(self::TEL_BAILLEUR, ['texte' => 'Une question.']);
        $this->ecrireUnMessage('Toujours rien.');
        $this->assertSame([], FauxCanal::$envois);

        // Un START, de l'un ou l'autre de ses numéros, rouvre.
        $this->travel(1)->minutes();
        $this->recevoirDuFaux(self::TEL_BAILLEUR, ['texte' => 'START']);
        $this->ecrireUnMessage('Après START.');
        $this->assertSame([self::TEL_BAILLEUR], $this->numerosEcrits());
        $this->assertNull($this->getJson('/api/conversations/'.$this->fil->id.'/context')->json('data.pont.'.$this->bailleur->id.'.opposition_at'));
    }

    /** Le STOP reste celui de la personne quand le numéro qui l'a envoyé quitte le compte, et passé l'effacement des numéros. */
    public function test_le_stop_survit_au_retrait_du_numero_et_a_la_retention(): void
    {
        $this->joindre();
        $this->recevoirDuFaux(self::SECOND, ['texte' => 'STOP']);
        $this->bailleur->forceFill(['secondary_phone' => null, 'secondary_phone_verified_at' => null])->save();

        $this->ecrireUnMessage('Après STOP.');
        $this->assertSame([], FauxCanal::$envois);

        $this->travel(95)->days();
        $this->artisan('pont:effacer-numeros')->assertSuccessful();
        $this->assertTrue(app(PersonneDuPont::class)->oppose($this->bailleur));
    }

    /** « Jusqu'à un nouvel accord » : le bouton touché APRÈS le STOP, depuis un numéro qui n'est pas opposé. */
    public function test_un_nouvel_accord_leve_le_stop_de_l_autre_numero(): void
    {
        $this->inviter()->assertCreated();
        $this->recevoirDuFaux(self::SECOND, ['texte' => 'STOP']);
        $this->travel(1)->minutes();
        FauxCanal::$envois = [];

        $this->accepter();
        $this->ecrireUnMessage('Reprise.');

        $this->assertSame([self::TEL_BAILLEUR], $this->numerosEcrits());
    }

    /** Après 90 jours sans message, le numéro des relais est effacé : l'accord du canal dit encore lequel a accepté. */
    public function test_apres_la_retention_le_pont_ecrit_encore_au_numero_qui_a_accepte(): void
    {
        $this->joindre();
        $this->travel(95)->days();
        $this->artisan('pont:effacer-numeros')->assertSuccessful();
        // L'ancien principal passe second : l'accord le suit.
        $this->bailleur->forceFill(['phone' => self::SECOND, 'secondary_phone' => self::TEL_BAILLEUR, 'secondary_phone_verified_at' => now()])->save();

        $this->ecrireUnMessage('Encore là ?');

        $this->assertSame([self::TEL_BAILLEUR], $this->numerosEcrits());
    }
}
