<?php

namespace Tests\Feature\Pont;

use App\Models\ActionLink;
use App\Models\Enums\VisitStatus;
use App\Models\Message;
use App\Models\MessageRelay;
use App\Models\PropertyVisit;
use App\Models\User;
use App\Services\Messaging\EvenementsDuFil;
use App\Services\Notifications\Sms\SmsResult;
use App\Services\Pont\Canaux\SuiviDesSms;
use App\Services\Pont\EtatDAccord;
use App\Services\Pont\ResultatDEnvoi;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Illuminate\Testing\TestResponse;
use Laravel\Sanctum\Sanctum;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\ApiTestCase;
use Tests\Support\Pont\FauxCanal;
use Tests\Support\SceneDuPont;

/**
 * TCK-3175 (P253.08, ADR-0132, amendement du 2026-12-23, point 4) — l'agence lit le statut réel du lien d'action, et
 * peut le renvoyer quand il n'est pas arrivé ; l'ancien lien ne meurt qu'une fois le nouveau accepté par le canal ;
 * rien ne repart tout seul.
 */
class EchecEtRenvoiDuLienTest extends ApiTestCase
{
    use RefreshDatabase;
    use SceneDuPont;

    private PropertyVisit $visite;

    protected function setUp(): void
    {
        parent::setUp();
        Notification::fake();
        FauxCanal::remettreAZero();
        $this->monterLePont();
        config()->set('messagerie.canaux.'.FauxCanal::NOM, ['actif' => true, 'pilote' => FauxCanal::class]);
        config()->set('messagerie.repli', [FauxCanal::NOM]);
        FauxCanal::$numeros = ['FAUX-A' => $this->agence->id];
        FauxCanal::$boutons = true;
        $this->agence->update(['settings' => array_replace($this->agence->settings ?? [], ['owners_confirm_visits' => true])]);
        $this->bailleur->forceFill(['phone' => self::TEL_BAILLEUR, 'phone_verified_at' => now()])->save();
        MessageRelay::query()->create([
            'purpose' => MessageRelay::PURPOSE_INVITATION, 'direction' => MessageRelay::DIRECTION_OUT,
            'conversation_id' => $this->fil->id, 'agency_id' => $this->agence->id, 'user_id' => $this->bailleur->id,
            'channel' => FauxCanal::NOM, 'phone' => self::TEL_BAILLEUR, 'status' => MessageRelay::STATUS_ACCEPTE,
        ]);
        $this->visite = PropertyVisit::factory()->create([
            'property_id' => $this->bien->id, 'visitor_id' => User::factory()->create()->id, 'agent_id' => $this->auteur->id,
            'status' => VisitStatus::Scheduled, 'scheduled_at' => now()->addDays(3), 'duration_minutes' => 30,
        ]);
    }

    public function test_un_echec_immediat_se_dit_et_laisse_l_ancien_lien_vivant(): void
    {
        $this->evenement();
        $ancien = $this->dernierJeton();
        $this->canalEnPanne();

        $second = $this->evenement();

        $trace = $this->trace($second);
        $this->assertSame([$this->bailleur->id, MessageRelay::STATUS_ECHEC, null, true], [$trace['user_id'], $trace['status'], $trace['sent_at'], $trace['resendable']]);
        $this->assertCount(2, FauxCanal::$envois, 'aucun renvoi automatique');
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/a/{$ancien}")->assertOk();
    }

    public function test_un_echec_tardif_se_dit_et_rien_ne_repart_tout_seul(): void
    {
        $evenement = $this->evenement();
        $this->assertSame([MessageRelay::STATUS_ENVOYE, false], [$this->trace($evenement)['status'], $this->trace($evenement)['resendable']]);

        $this->accuseDEchec();

        $trace = $this->trace($evenement);
        $this->assertSame([MessageRelay::STATUS_ECHEC, true], [$trace['status'], $trace['resendable']]);
        $this->assertCount(1, FauxCanal::$envois);
        $this->assertSame(1, ActionLink::query()->count());
    }

    public function test_l_agence_renvoie_le_lien_et_l_envoi_reussi_revoque_l_ancien(): void
    {
        $evenement = $this->evenement();
        $ancien = $this->dernierJeton();
        $this->accuseDEchec();

        $this->renvoyer($evenement)->assertCreated();

        $trace = $this->trace($evenement);
        $this->assertSame([MessageRelay::STATUS_ENVOYE, false], [$trace['status'], $trace['resendable']]);
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/a/{$ancien}")->assertStatus(410)->assertJsonPath('code', 'action_link.revoked');
        $this->getJson('/api/a/'.$this->dernierJeton())->assertOk();
    }

    public function test_un_renvoi_en_echec_se_dit_et_laisse_l_ancien_vivant(): void
    {
        $evenement = $this->evenement();
        $ancien = $this->dernierJeton();
        $this->accuseDEchec();
        $this->canalEnPanne();

        $this->renvoyer($evenement)->assertStatus(422)->assertJsonPath('code', 'pont.link_not_sent');

        FauxCanal::$resultats['text'] = new ResultatDEnvoi(ResultatDEnvoi::ECHEC, forme: 'text', ambigu: true, motif: 'délai');
        $this->renvoyer($evenement)->assertStatus(422)->assertJsonPath('code', 'pont.link_uncertain');
        $this->assertTrue($this->trace($evenement)['resendable']);
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/a/{$ancien}")->assertOk();
    }

    public function test_une_personne_opposee_ne_recoit_rien_et_l_ancien_lien_reste_vivant(): void
    {
        $premier = $this->evenement();
        $ancien = $this->dernierJeton();
        $this->accuseDEchec();
        FauxCanal::$accords[self::TEL_BAILLEUR] = EtatDAccord::Oppose;

        $this->renvoyer($premier)->assertStatus(422)->assertJsonPath('code', 'pont.opted_out');

        $this->assertCount(1, FauxCanal::$envois);
        $this->assertSame(1, ActionLink::query()->count());
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/a/{$ancien}")->assertOk();
    }

    /** Un SMS retenu pour la nuit n'est pas encore accepté : l'ancien lien meurt à son départ réel. */
    public function test_un_envoi_programme_ne_revoque_l_ancien_qu_a_son_depart(): void
    {
        $this->evenement();
        $ancien = ActionLink::query()->sole();
        config()->set('messagerie.repli', ['sms']);
        $relais = MessageRelay::query()->create([
            'purpose' => MessageRelay::PURPOSE_ACTION_LINK, 'direction' => MessageRelay::DIRECTION_OUT, 'conversation_id' => $this->fil->id,
            'user_id' => $this->bailleur->id, 'phone' => self::TEL_BAILLEUR, 'channel' => 'sms', 'provider_message_id' => 'differe:x', 'status' => MessageRelay::STATUS_PROGRAMME,
        ]);
        $neuf = $ancien->replicate(['token_hash'])->forceFill(['token_hash' => str_repeat('a', 64), 'message_relay_id' => $relais->id]);
        $neuf->save();
        $this->assertNull($ancien->fresh()->revoked_at);

        app(SuiviDesSms::class)->noterLeDepart('differe:x', new SmsResult(to: self::TEL_BAILLEUR, provider: 'null', status: SmsResult::STATUS_SENT, providerMessageId: 'm-1'));

        $this->assertNotNull($ancien->fresh()->revoked_at);
        $this->assertNull($neuf->fresh()->revoked_at);
    }

    public function test_on_ne_renvoie_ni_un_lien_arrive_ni_un_geste_fait_ni_vers_qui_n_est_plus_joint(): void
    {
        $evenement = $this->evenement();
        $this->renvoyer($evenement)->assertStatus(422)->assertJsonPath('code', 'pont.link_not_resendable');
        $this->accuseDEchec();

        $this->bailleur->forceFill(['status' => 'blocked'])->save();
        $this->renvoyer($evenement)->assertStatus(422)->assertJsonPath('code', 'pont.unreachable');
        $this->bailleur->forceFill(['status' => 'active'])->save();

        $this->visite->forceFill(['status' => VisitStatus::Confirmed])->save();
        $this->renvoyer($evenement)->assertStatus(422)->assertJsonPath('code', 'pont.link_not_resendable');

        $this->fil->participants()->updateExistingPivot($this->bailleur->id, ['left_at' => now()]);
        $this->renvoyer($evenement)->assertStatus(422)->assertJsonPath('code', 'pont.not_participant');
        $this->assertCount(1, FauxCanal::$envois);
    }

    /** P325.06 (TCK-3765, décision du porteur) — un lien arrivé puis expiré se renvoie tant que le geste est attendu. */
    public function test_un_lien_arrive_puis_expire_se_renvoie_tant_que_le_geste_est_attendu(): void
    {
        $this->visite->forceFill(['scheduled_at' => now()->addDays(20)])->save();
        $evenement = $this->evenement();
        $ancien = $this->dernierJeton();

        $this->travel(6)->days();
        $this->assertFalse($this->trace($evenement)['resendable'], 'arrivé et vivant');
        $this->renvoyer($evenement)->assertStatus(422)->assertJsonPath('code', 'pont.link_not_resendable');

        $this->travel(2)->days();
        $this->assertTrue($this->trace($evenement)['resendable']);
        $this->renvoyer($evenement)->assertCreated();

        $this->assertFalse($this->trace($evenement)['resendable']);
        $this->assertNotSame($ancien, $this->dernierJeton());
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/a/{$ancien}")->assertStatus(410)->assertJsonPath('code', 'action_link.revoked');
        $this->getJson('/api/a/'.$this->dernierJeton())->assertOk()->assertJsonPath('data.state', 'open');
        $this->assertTrue(ActionLink::query()->latest('id')->firstOrFail()->expires_at->equalTo(now()->addDays(7)->startOfSecond()));
    }

    /** Ni offert ni accepté : le geste est fait, l'heure de la visite est passée (P325.05), ou le lien a servi. */
    #[DataProvider('expiresSansObjet')]
    public function test_un_lien_expire_dont_le_geste_n_est_plus_attendu_ne_se_renvoie_pas(string $cas): void
    {
        $this->visite->forceFill(['scheduled_at' => now()->addDays(20)])->save();
        $evenement = $this->evenement();
        match ($cas) {
            'fait' => $this->visite->forceFill(['status' => VisitStatus::Confirmed])->save(),
            'heure passée' => $this->visite->forceFill(['scheduled_at' => now()->addDays(3)])->save(),
            default => ActionLink::query()->sole()->forceFill(['used_at' => now()])->save(),
        };
        $this->travel(8)->days();

        $this->assertFalse($this->trace($evenement)['resendable']);
        $this->renvoyer($evenement)->assertStatus(422)->assertJsonPath('code', 'pont.link_not_resendable');
        $this->assertCount(1, FauxCanal::$envois);
    }

    /** @return array<string, array{string}> */
    public static function expiresSansObjet(): array
    {
        return ['geste fait' => ['fait'], 'heure passée' => ['heure passée'], 'lien utilisé' => ['utilisé']];
    }

    public function test_seul_le_personnel_du_fil_renvoie_et_lit_la_trace(): void
    {
        $evenement = $this->evenement();
        $this->accuseDEchec();

        foreach ([$this->locataire, $this->bailleur, $this->agentAilleurs] as $lecteur) {
            $this->renvoyer($evenement, $lecteur)->assertForbidden();
            $this->assertArrayNotHasKey('action_links', $this->message($evenement, $lecteur));
        }
        $this->assertCount(1, FauxCanal::$envois);
    }

    private function evenement(): Message
    {
        return app(EvenementsDuFil::class)->ecrire($this->fil, $this->visite, 'visit.rescheduled', ['scheduled_at' => null], [$this->bailleur]);
    }

    private function canalEnPanne(): void
    {
        FauxCanal::$resultats['text'] = new ResultatDEnvoi(ResultatDEnvoi::ECHEC, forme: 'text', motif: 'refus');
    }

    private function accuseDEchec(): void
    {
        $id = (string) MessageRelay::query()->where('purpose', MessageRelay::PURPOSE_ACTION_LINK)->latest('id')->value('provider_message_id');
        $this->app['auth']->forgetGuards();
        $this->withHeaders(['X-Faux-Signature' => 'ok'])->postJson('/api/webhooks/messagerie/faux/'.FauxCanal::JETON, ['accuses' => [['id' => $id, 'statut' => 'failed']]])->assertOk();
    }

    private function dernierJeton(): string
    {
        $this->assertSame(1, preg_match('#/fil/a/([A-Za-z0-9_-]{43})#', (string) end(FauxCanal::$envois)['texte'], $m));

        return $m[1];
    }

    private function renvoyer(Message $evenement, ?User $par = null): TestResponse
    {
        $this->app['auth']->forgetGuards();
        Sanctum::actingAs($par ?? $this->auteur);

        return $this->postJson('/api/conversations/'.$this->fil->id.'/pont/liens', ['message_id' => $evenement->id, 'user_id' => $this->bailleur->id]);
    }

    /** @return array<string, mixed> */
    private function trace(Message $evenement): array
    {
        $traces = $this->message($evenement, $this->auteur)['action_links'] ?? null;
        $this->assertIsArray($traces);
        $this->assertCount(1, $traces);

        return $traces[0];
    }

    /** @return array<string, mixed> */
    private function message(Message $evenement, User $lecteur): array
    {
        $this->app['auth']->forgetGuards();
        Sanctum::actingAs($lecteur);

        return collect($this->getJson('/api/conversations/'.$this->fil->id.'/messages')->assertOk()->json('data'))->firstWhere('id', $evenement->id);
    }
}
