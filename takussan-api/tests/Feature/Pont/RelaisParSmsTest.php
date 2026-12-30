<?php

namespace Tests\Feature\Pont;

use App\Jobs\SendDeferredSmsJob;
use App\Models\MessageRelay;
use App\Models\NotificationDeliveryAttempt;
use App\Services\Notifications\Sms\DeliveryAttemptUpdater;
use App\Services\Notifications\Sms\Dlr\DlrReportApplier;
use App\Services\Notifications\Sms\Dlr\SmsDlrRecord;
use App\Services\Notifications\Sms\SmsResult;
use App\Services\Pont\Canaux\Sms;
use App\Services\Pont\EtatDAccord;
use App\Services\Pont\ResultatDEnvoi;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Laravel\Sanctum\Sanctum;
use Tests\ApiTestCase;
use Tests\Support\Pont\FauxCanal;
use Tests\Support\SceneDuPont;

/**
 * TCK-3109 (ADR-0132 § 4, P253.09) — un message secouru par SMS, sur le VRAI routeur SMS (pilote `log`) : le relais
 * suit ses accusés, et un SMS retenu par les heures calmes est « programmé » jusqu'à son départ réel.
 */
class RelaisParSmsTest extends ApiTestCase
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
        config()->set('sms.default_driver', 'router');
        config()->set('sms.quiet_hours.enabled', true);
        config()->set('sms.fallback_chains', ['default' => ['log']]);
        FauxCanal::$numeros = ['FAUX-A' => $this->agence->id];
        MessageRelay::query()->create([
            'purpose' => MessageRelay::PURPOSE_INVITATION, 'direction' => MessageRelay::DIRECTION_OUT,
            'conversation_id' => $this->fil->id, 'agency_id' => $this->agence->id, 'user_id' => $this->bailleur->id,
            'channel' => FauxCanal::NOM, 'phone' => self::TEL_BAILLEUR, 'status' => MessageRelay::STATUS_ACCEPTE,
        ]);
        FauxCanal::$resultats['text'] = new ResultatDEnvoi(ResultatDEnvoi::ECHEC, forme: 'text', motif: 'refus');
        $this->travelTo(CarbonImmutable::parse('2026-12-23 14:00', 'Africa/Dakar'));
    }

    /** Un message du personnel, secouru par SMS : son seul relais. */
    private function secouru(string $texte = 'Le plombier passe mardi.'): MessageRelay
    {
        $message = $this->ecrireUnMessage($texte);
        $relais = MessageRelay::query()->where('message_id', $message->id)->sole();
        $this->assertSame('sms', $relais->channel);

        return $relais;
    }

    /** De nuit : le relais, et le job que le routeur a mis en file pour 6 h. */
    private function secouruLaNuit(): array
    {
        Queue::fake([SendDeferredSmsJob::class]);
        $this->travelTo(CarbonImmutable::parse('2026-12-23 23:30', 'Africa/Dakar'));
        $relais = $this->secouru();
        $job = Queue::pushed(SendDeferredSmsJob::class)->sole();
        $this->travelTo(CarbonImmutable::parse('2026-12-24 06:00', 'Africa/Dakar'));

        return [$relais, $job];
    }

    private function accuse(MessageRelay $relais, string $statut, string $fournisseur = 'log'): void
    {
        app(DeliveryAttemptUpdater::class)->applyStatus($fournisseur, (string) $relais->provider_message_id, $statut,
            failureReason: $statut === 'failed' ? 'DeliveryImpossible' : null,
            deliveredAt: $statut === 'delivered' ? now() : null,
            statusPrecedence: DeliveryAttemptUpdater::SMS_STATUS_PRECEDENCE);
    }

    public function test_l_accuse_remis_du_fournisseur_avance_le_relais_sans_retour_en_arriere(): void
    {
        $relais = $this->secouru();
        $this->assertSame(['log', 'envoye'], [$relais->provider, $relais->status]);

        $this->accuse($relais, 'delivered', 'orange');
        $this->assertSame('envoye', $relais->fresh()->status, "l'identifiant d'un autre fournisseur ne vise pas ce relais");

        $this->accuse($relais, 'delivered');
        $this->assertSame('remis', $relais->fresh()->status);
        $this->assertNotNull($relais->fresh()->delivered_at);

        $this->accuse($relais, 'failed');
        $this->assertSame('remis', $relais->fresh()->status);
    }

    public function test_l_accuse_echec_du_dernier_canal_n_ecrit_pas_de_second_relais(): void
    {
        $relais = $this->secouru();

        $this->accuse($relais, 'failed');
        $this->accuse($relais, 'failed');

        $this->assertSame(['echec', 'DeliveryImpossible'], [$relais->fresh()->status, $relais->fresh()->failure_reason]);
        $this->assertSame(1, MessageRelay::query()->where('message_id', $relais->message_id)->count());
        $this->assertSame(1, NotificationDeliveryAttempt::query()->count(), 'rien de réémis');
    }

    public function test_un_accuse_tire_s_applique_comme_un_accuse_pousse(): void
    {
        $relais = $this->secouru();
        $relais->forceFill(['provider' => 'mtarget', 'provider_message_id' => 'ticket-1'])->save();
        NotificationDeliveryAttempt::query()->update(['provider' => 'mtarget', 'provider_message_id' => 'ticket-1']);

        app(DlrReportApplier::class)->apply('mtarget', $this->rapport('ticket-1', 3));

        $this->assertSame('remis', $relais->fresh()->status);
    }

    private function rapport(string $ticket, int $statut): SmsDlrRecord
    {
        return new SmsDlrRecord(ticket: $ticket, statusCode: $statut, statusText: null, msisdn: self::TEL_BAILLEUR);
    }

    public function test_un_sms_retenu_pour_la_nuit_est_programme_puis_envoye_a_son_depart(): void
    {
        [$relais, $job] = $this->secouruLaNuit();
        $this->assertSame(['programme', null], [$relais->status, $relais->sent_at]);
        Sanctum::actingAs($this->auteur);
        $page = $this->getJson('/api/conversations/'.$this->fil->id.'/messages')->assertOk();
        $this->assertSame('programme', collect($page->json('data'))->firstWhere('id', $relais->message_id)['relays'][0]['status']);

        app()->call([$job, 'handle']);

        $parti = $relais->fresh();
        $this->assertSame(['envoye', 'log'], [$parti->status, $parti->provider]);
        $this->assertStringStartsWith('log_', (string) $parti->provider_message_id);
        $this->assertTrue($parti->sent_at->equalTo(now()));

        // L'accusé du matin le retrouve ; le job rejoué ne renvoie rien.
        $this->accuse($parti, 'delivered');
        app()->call([$job, 'handle']);
        $this->assertSame('remis', $relais->fresh()->status);
        $this->assertSame(1, NotificationDeliveryAttempt::query()->where('status', '!=', 'deferred_to_fallback')->count());
    }

    public function test_un_stop_recu_dans_la_nuit_arrete_le_sms_programme(): void
    {
        [$relais, $job] = $this->secouruLaNuit();
        FauxCanal::$accords[self::TEL_BAILLEUR] = EtatDAccord::Oppose;

        app()->call([$job, 'handle']);

        $this->assertSame(['non_envoye', null], [$relais->fresh()->status, $relais->fresh()->sent_at]);
        $this->assertSame(0, NotificationDeliveryAttempt::query()->where('provider', 'log')->count());
    }

    public function test_un_depart_refuse_ou_abandonne_met_le_relais_en_echec(): void
    {
        [$relais, $job] = $this->secouruLaNuit();
        config()->set('sms.fallback_chains', ['default' => []]);
        app()->call([$job, 'handle']);
        $this->assertSame(['echec', 'no_provider_available'], [$relais->fresh()->status, $relais->fresh()->failure_reason]);

        // Le job meurt sans avoir rendu de résultat : le relais ne reste pas « programmé ».
        $relais->forceFill(['status' => MessageRelay::STATUS_PROGRAMME, 'provider_message_id' => $job->context['pont_relais']])->save();
        $job->failed(new \RuntimeException('tué'));
        $this->assertSame('echec', $relais->fresh()->status);
    }

    /** Le quota d'un opérateur, sans autre fournisseur après lui : rien n'est parti ni programmé, ce n'est pas « envoyé ». */
    public function test_un_quota_epuise_sans_autre_fournisseur_est_un_echec(): void
    {
        $resultat = Sms::resultat(SmsResult::deferred(self::TEL_BAILLEUR, 'orange', 'orange_daily_cap_reached'));

        $this->assertSame(['echec', 'orange_daily_cap_reached', false], [$resultat->statut, $resultat->motif, $resultat->ambigu]);
    }

    /** Un SMS reporté qui ne vient pas du pont : l'opposition au pont ne le retient pas, et aucun relais n'est écrit. */
    public function test_un_sms_reporte_hors_du_pont_ne_change_pas(): void
    {
        FauxCanal::$accords[self::TEL_BAILLEUR] = EtatDAccord::Oppose;
        $avant = MessageRelay::query()->count();

        app()->call([new SendDeferredSmsJob([self::TEL_BAILLEUR], 'Votre loyer.', ['agency_id' => $this->agence->id]), 'handle']);

        $this->assertSame(1, NotificationDeliveryAttempt::query()->where('provider', 'log')->where('status', 'sent')->count());
        $this->assertSame($avant, MessageRelay::query()->count());
    }
}
